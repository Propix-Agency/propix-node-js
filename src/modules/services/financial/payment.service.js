import mongoose from "mongoose";

import Invoice from "../../models/financial/invoice.model.js";
import Payment from "../../models/financial/payment.model.js";
import Transaction from "../../models/financial/transaction.model.js";

import Subscription from "../../models/subscription/subscription.model.js";

import {
  PRICING_INTERVALS,
  PRICING_TARGETS,
} from "../../models/financial/financial.constants.js";

import {
  SUBSCRIPTION_SOURCES,
  SUBSCRIPTION_STATUSES,
} from "../../models/subscription/subscription.constants.js";

import {
  CURRENCIES,
  INVOICE_STATUSES,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  TRANSACTION_SOURCES,
  TRANSACTION_STATUSES,
  TRANSACTION_TYPES,
} from "../../models/financial/financial.constants.js";

import { redeemCouponForInvoice } from "./coupon.service.js";
import { recordInvoicePayment } from "./invoice.service.js";
import { debitWallet } from "./wallet.service.js";

import { AppError } from "../../../middlewares/errorHandling/appError.js";

const fail = (status, message, code, details) => {
  throw new AppError(status, message, code, details);
};

const ensureObject = (value, fieldName = "Input") => {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    fail(400, `${fieldName} must be an object.`, "INVALID_INPUT");
  }
};

const ensureAllowedFields = (data, allowedFields) => {
  const unsupported = Object.keys(data).filter(
    (field) => !allowedFields.has(field),
  );

  if (unsupported.length) {
    fail(
      400,
      `Unsupported fields: ${unsupported.join(", ")}`,
      "UNSUPPORTED_FIELDS",
    );
  }
};

const ensureId = (value, fieldName) => {
  if (!mongoose.isObjectIdOrHexString(value)) {
    fail(
      400,
      `A valid ${fieldName} is required.`,
      `INVALID_${fieldName.toUpperCase()}`,
    );
  }

  return new mongoose.Types.ObjectId(value);
};

const ensureAmount = (value) => {
  ensureObject(value, "Amount");

  ensureAllowedFields(value, new Set(["amount", "currency"]));

  if (!Number.isSafeInteger(value.amount) || value.amount <= 0) {
    fail(400, "A positive safe integer amount is required.", "INVALID_AMOUNT");
  }

  if (
    typeof value.currency !== "string" ||
    !CURRENCIES.includes(value.currency.trim().toUpperCase())
  ) {
    fail(400, "Unsupported payment currency.", "INVALID_CURRENCY");
  }

  return {
    amount: value.amount,
    currency: value.currency.trim().toUpperCase(),
  };
};

const ensureIdempotencyKey = (value, userId) => {
  if (typeof value !== "string" || !value.trim() || value.trim().length > 100) {
    fail(
      400,
      "A valid idempotency key is required.",
      "INVALID_IDEMPOTENCY_KEY",
    );
  }

  return `wallet-payment:${userId}:${value.trim()}`;
};

const assertActiveTransactionSession = (session) => {
  if (!session || typeof session.inTransaction !== "function") {
    fail(
      400,
      "A valid MongoDB transaction session is required.",
      "TRANSACTION_SESSION_REQUIRED",
    );
  }

  if (!session.inTransaction()) {
    fail(
      409,
      "The supplied MongoDB session must have an active transaction.",
      "TRANSACTION_NOT_ACTIVE",
    );
  }
};

const addDays = (date, days) => {
  const result = new Date(date);
  result.setUTCDate(result.getUTCDate() + days);

  return result;
};

const addCalendarMonths = (date, months) => {
  const result = new Date(date);
  const originalDay = result.getUTCDate();

  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + months);

  const lastDay = new Date(
    Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0),
  ).getUTCDate();

  result.setUTCDate(Math.min(originalDay, lastDay));

  return result;
};

const calculateSubscriptionExpiration = (startsAt, pricing) => {
  const durationDays = pricing.duration_days;
  const freeTrialDays = pricing.free_trial_days;

  if (
    durationDays != null &&
    (!Number.isSafeInteger(durationDays) || durationDays <= 0)
  ) {
    fail(
      409,
      "Subscription duration snapshot is invalid.",
      "INVALID_SUBSCRIPTION_DURATION",
    );
  }

  if (!Number.isSafeInteger(freeTrialDays) || freeTrialDays < 0) {
    fail(
      409,
      "Subscription free trial snapshot is invalid.",
      "INVALID_SUBSCRIPTION_FREE_TRIAL",
    );
  }

  let expiresAt;

  if (durationDays != null) {
    expiresAt = addDays(startsAt, durationDays + freeTrialDays);
  } else {
    switch (pricing.interval) {
      case PRICING_INTERVALS.DAILY:
        expiresAt = addDays(startsAt, 1 + freeTrialDays);
        break;

      case PRICING_INTERVALS.MONTHLY:
        expiresAt = addDays(addCalendarMonths(startsAt, 1), freeTrialDays);
        break;

      case PRICING_INTERVALS.YEARLY:
        expiresAt = addDays(addCalendarMonths(startsAt, 12), freeTrialDays);
        break;

      case PRICING_INTERVALS.ONE_TIME:
      default:
        fail(
          409,
          "A finite subscription duration is required.",
          "SUBSCRIPTION_DURATION_REQUIRED",
        );
    }
  }

  if (
    !(expiresAt instanceof Date) ||
    Number.isNaN(expiresAt.getTime()) ||
    expiresAt <= startsAt
  ) {
    fail(
      409,
      "Calculated subscription expiration date is invalid.",
      "INVALID_SUBSCRIPTION_EXPIRATION",
    );
  }

  return expiresAt;
};

const createPaidInvoiceSubscriptions = async ({ invoice, session }) => {
  const subscriptionItems = (invoice.items ?? []).filter(
    (item) => item.target === PRICING_TARGETS.SUBSCRIPTION_PLAN,
  );

  if (subscriptionItems.length === 0) {
    return [];
  }

  const activationTime =
    invoice.paidAt instanceof Date && !Number.isNaN(invoice.paidAt.getTime())
      ? invoice.paidAt
      : new Date();

  const existingSubscriptions = await Subscription.find({
    user_id: invoice.user,
    status: {
      $in: [SUBSCRIPTION_STATUSES.ACTIVE, SUBSCRIPTION_STATUSES.SCHEDULED],
    },
  }).session(session);

  // An active lifetime subscription prevents commercial purchases.
  const lifetimeSubscription = existingSubscriptions.find(
    (subscription) => subscription.expires_at == null,
  );

  if (lifetimeSubscription) {
    const isScheduled =
      lifetimeSubscription.status === SUBSCRIPTION_STATUSES.SCHEDULED;

    fail(
      409,
      isScheduled
        ? "A user with a scheduled lifetime subscription cannot purchase commercial subscriptions."
        : "A user with an active lifetime subscription cannot purchase commercial subscriptions.",
      isScheduled
        ? "SCHEDULED_LIFETIME_SUBSCRIPTION"
        : "ACTIVE_LIFETIME_SUBSCRIPTION",
    );
  }

  // Track the latest expiration date for each subscription category.
  const categoryExpirations = new Map();

  for (const subscription of existingSubscriptions) {
    const expiresAt = subscription.expires_at;
    const categoryId = subscription.plan_snapshot?.category_id;

    if (
      !categoryId ||
      !(expiresAt instanceof Date) ||
      Number.isNaN(expiresAt.getTime()) ||
      expiresAt <= activationTime
    ) {
      continue;
    }

    const key = String(categoryId);
    const currentExpiration = categoryExpirations.get(key);

    if (!currentExpiration || expiresAt > currentExpiration) {
      categoryExpirations.set(key, expiresAt);
    }
  }

  const subscriptionsToCreate = [];

  for (const item of subscriptionItems) {
    const snapshot = item.subscriptionSnapshot;
    const planSnapshot = snapshot?.plan_snapshot;
    const pricingSnapshot = planSnapshot?.pricing_snapshot;

    if (
      !planSnapshot ||
      !pricingSnapshot ||
      planSnapshot.is_admin_only !== false
    ) {
      fail(
        409,
        "The purchased subscription snapshot is invalid.",
        "INVALID_SUBSCRIPTION_SNAPSHOT",
      );
    }

    const categoryId = planSnapshot.category_id;

    if (!categoryId) {
      fail(
        409,
        "Subscription category is missing from the snapshot.",
        "SUBSCRIPTION_CATEGORY_MISSING",
      );
    }

    const categoryKey = String(categoryId);

    const existingExpiration = categoryExpirations.get(categoryKey);

    const startsAt =
      existingExpiration && existingExpiration > activationTime
        ? new Date(existingExpiration)
        : new Date(activationTime);

    const expiresAt = calculateSubscriptionExpiration(
      startsAt,
      pricingSnapshot,
    );

    const isScheduled = startsAt > activationTime;

    const {
      pricing_snapshot: ignoredPricingSnapshot,
      ...planSnapshotWithoutPricingSnapshot
    } = planSnapshot;

    subscriptionsToCreate.push({
      user_id: invoice.user,
      plan_id: planSnapshot.plan_id,
      invoice_id: invoice._id,
      source: SUBSCRIPTION_SOURCES.PURCHASE,

      status: isScheduled
        ? SUBSCRIPTION_STATUSES.SCHEDULED
        : SUBSCRIPTION_STATUSES.ACTIVE,

      starts_at: startsAt,
      expires_at: expiresAt,
      activated_at: isScheduled ? null : startsAt,

      plan_snapshot: {
        ...planSnapshotWithoutPricingSnapshot,
        pricing: pricingSnapshot,
      },

      entitlements_snapshot: snapshot.entitlements_snapshot ?? [],

      grant: null,
    });

    // A subsequent item from the same category starts after this one.
    categoryExpirations.set(categoryKey, expiresAt);
  }

  return Subscription.create(subscriptionsToCreate, { session });
};

const assertMatchingPayment = (payment, data) => {
  const matches =
    String(payment.invoice) === String(data.invoiceId) &&
    String(payment.user) === String(data.userId) &&
    payment.method === PAYMENT_METHODS.WALLET &&
    payment.amount.amount === data.amount.amount &&
    payment.amount.currency === data.amount.currency;

  if (!matches) {
    fail(
      409,
      "The idempotency key has already been used for a different payment.",
      "IDEMPOTENCY_KEY_CONFLICT",
    );
  }

  if (payment.status !== PAYMENT_STATUSES.SUCCEEDED || !payment.paidAt) {
    fail(
      409,
      "The existing payment is not in a successful state.",
      "PAYMENT_NOT_REPLAYABLE",
    );
  }
};

const findExistingPayment = async ({
  idempotencyKey,
  data,
  session = null,
}) => {
  let paymentQuery = Payment.findOne({ idempotencyKey });

  if (session) {
    paymentQuery = paymentQuery.session(session);
  }

  const payment = await paymentQuery;

  if (!payment) {
    return null;
  }

  assertMatchingPayment(payment, data);

  let transactionQuery = Transaction.findOne({
    user: data.userId,
    referenceId: payment._id,
    source: TRANSACTION_SOURCES.PAYMENT,
    type: TRANSACTION_TYPES.DEBIT,
  });

  if (session) {
    transactionQuery = transactionQuery.session(session);
  }

  const transaction = await transactionQuery;

  const expectedTransactionKey = `wallet:debit:payment:${payment._id}`;

  if (
    !transaction ||
    transaction.status !== TRANSACTION_STATUSES.COMPLETED ||
    transaction.idempotencyKey !== expectedTransactionKey ||
    transaction.amount.amount !== data.amount.amount ||
    transaction.amount.currency !== data.amount.currency
  ) {
    fail(
      500,
      "The existing payment has no consistent wallet ledger entry.",
      "PAYMENT_LEDGER_INCONSISTENT",
    );
  }

  let invoiceQuery = Invoice.findOne({
    _id: payment.invoice,
    user: data.userId,
  });

  if (session) {
    invoiceQuery = invoiceQuery.session(session);
  }

  const invoice = await invoiceQuery;

  if (!invoice) {
    fail(
      500,
      "The existing payment references a missing invoice.",
      "PAYMENT_INVOICE_INCONSISTENT",
    );
  }

  return {
    payment,
    transaction,
    invoice,
    replayed: true,
  };
};

/**
 * Execute an operation inside a MongoDB transaction.
 *
 * When an external session is supplied, its lifecycle remains
 * entirely under the caller's responsibility.
 */
const withMongoTransaction = async (operation, externalSession = null) => {
  if (externalSession) {
    return operation(externalSession);
  }

  const session = await mongoose.startSession();

  try {
    let result;

    await session.withTransaction(async () => {
      result = await operation(session);
    });

    return result;
  } finally {
    await session.endSession();
  }
};

/**
 * Pay an invoice using the user's wallet.
 *
 * Wallet debit, Payment creation, Transaction ledger entry,
 * Invoice settlement, and coupon redemption are committed atomically.
 */
export const payInvoiceWithWallet = async (input = {}) => {
  ensureObject(input);

  ensureAllowedFields(
    input,
    new Set(["invoiceId", "userId", "amount", "idempotencyKey", "session"]),
  );

  const data = {
    invoiceId: ensureId(input.invoiceId, "invoice_id"),
    userId: ensureId(input.userId, "user_id"),
    amount: ensureAmount(input.amount),
  };

  const idempotencyKey = ensureIdempotencyKey(
    input.idempotencyKey,
    data.userId,
  );

  const externalSession = input.session;

  if (externalSession !== undefined) {
    assertActiveTransactionSession(externalSession);
  }

  try {
    return await withMongoTransaction(async (session) => {
      // 1. Return the existing payment if this request was already processed.
      const existing = await findExistingPayment({
        idempotencyKey,
        data,
        session,
      });

      if (existing) {
        return existing;
      }

      // 2. Verify invoice ownership inside the transaction.
      const invoice = await Invoice.findOne({
        _id: data.invoiceId,
        user: data.userId,
      }).session(session);

      if (!invoice) {
        fail(404, "Invoice not found.", "INVOICE_NOT_FOUND");
      }

      // 3. Verify that the invoice can receive payments.
      const payableStatuses = [
        INVOICE_STATUSES.OPEN,
        INVOICE_STATUSES.PARTIALLY_PAID,
        INVOICE_STATUSES.OVERDUE,
      ];

      if (!payableStatuses.includes(invoice.status)) {
        fail(
          409,
          "This invoice cannot receive payments.",
          "INVOICE_NOT_PAYABLE",
        );
      }

      if (invoice.currency !== data.amount.currency) {
        fail(
          409,
          "Payment currency does not match invoice currency.",
          "PAYMENT_CURRENCY_MISMATCH",
        );
      }

      if (
        !Number.isSafeInteger(invoice.amountDue?.amount) ||
        invoice.amountDue.amount <= 0
      ) {
        fail(
          409,
          "The invoice has no outstanding amount.",
          "INVOICE_NO_AMOUNT_DUE",
        );
      }

      if (data.amount.amount > invoice.amountDue.amount) {
        fail(
          409,
          "Payment amount exceeds the outstanding invoice balance.",
          "PAYMENT_EXCEEDS_AMOUNT_DUE",
        );
      }

      // 4. Create the successful payment record.
      const [payment] = await Payment.create(
        [
          {
            invoice: invoice._id,
            user: data.userId,
            amount: data.amount,
            method: PAYMENT_METHODS.WALLET,
            status: PAYMENT_STATUSES.SUCCEEDED,
            paidAt: new Date(),
            idempotencyKey,
          },
        ],
        { session },
      );

      // 5. Debit the wallet and create its immutable ledger entry.
      const debitResult = await debitWallet({
        userId: data.userId,
        amount: data.amount,
        source: TRANSACTION_SOURCES.PAYMENT,
        referenceId: payment._id,
        idempotencyKey: `payment:${payment._id}`,
        description: `Payment for invoice ${invoice.invoiceNumber}`,
        session,
      });

      // 6. Record the payment against the invoice.
      const updatedInvoice = await recordInvoicePayment({
        invoiceId: invoice._id,
        amount: data.amount,
        session,
      });

      // 7. Redeem the invoice coupon after successful payment.
      // The coupon service prevents duplicate redemption for this invoice.
      await redeemCouponForInvoice({
        invoice,
        payment,
        session,
      });

      if (updatedInvoice.status === INVOICE_STATUSES.PAID) {
        if (updatedInvoice.amountDue?.amount !== 0) {
          fail(
            500,
            "A paid invoice cannot have an outstanding balance.",
            "PAID_INVOICE_BALANCE_INCONSISTENT",
          );
        }

        await createPaidInvoiceSubscriptions({
          invoice: updatedInvoice,
          session,
        });
      }

      return {
        payment,
        transaction: debitResult.transaction,
        invoice: updatedInvoice,
        replayed: false,
      };
    }, externalSession ?? null);
  } catch (error) {
    // An external transaction belongs to its caller.
    // Do not attempt duplicate-key recovery inside an aborted external transaction.
    if (externalSession !== undefined) {
      throw error;
    }

    // Recover safely if another concurrent request committed
    // the same idempotency key first.
    if (error?.code === 11000) {
      const existing = await findExistingPayment({
        idempotencyKey,
        data,
      });

      if (existing) {
        return existing;
      }
    }

    throw error;
  }
};

export default {
  payInvoiceWithWallet,
};
