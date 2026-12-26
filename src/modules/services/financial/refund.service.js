import mongoose from "mongoose";
import {
  INVOICE_STATUSES,
  PAYMENT_STATUSES,
  REFUND_DECISIONS,
  REFUND_EXECUTION_STATUSES,
  REFUND_INITIATION_TYPES,
  REFUND_STATUSES,
  TRANSACTION_SOURCES,
  TRANSACTION_TYPES,
} from "../../models/financial/financial.constants.js";
import Invoice from "../../models/financial/invoice.model.js";
import Payment from "../../models/financial/payment.model.js";
import Refund from "../../models/financial/refund.model.js";
import Transaction from "../../models/financial/transaction.model.js";
import Wallet from "../../models/financial/wallet.model.js";
import Subscription from "../../models/subscription/subscription.model.js";
import { creditWallet } from "./wallet.service.js";

import { AppError } from "../../../middlewares/errorHandling/appError.js";
import { SUBSCRIPTION_STATUSES } from "../../models/subscription/subscription.constants.js";
import { hasStaffPermission } from "./../personas/staff/staffPermission.service.js";

export const REFUND_PERMISSIONS = Object.freeze({
  VIEW: "financial.refunds.view",
  NOTE: "financial.refunds.note",
  INITIATE: "financial.refunds.initiate",
  APPROVE: "financial.refunds.approve",
  REJECT: "financial.refunds.reject",
});

const fail = (status, message, code, details) => {
  throw new AppError(status, message, code, details);
};

const ensureId = (value, field) => {
  if (!mongoose.isObjectIdOrHexString(value)) {
    fail(
      400,
      `A valid ${field} is required.`,
      `INVALID_${field.toUpperCase()}`,
    );
  }
  return value;
};

const ensureText = (value, field, max = 1000) => {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max) {
    fail(
      400,
      `${field} is required and must not exceed ${max} characters.`,
      `INVALID_${field.toUpperCase()}`,
    );
  }
  return value.trim();
};

const ensureMoney = (money, field = "amount") => {
  if (
    !money ||
    !Number.isSafeInteger(money.amount) ||
    money.amount <= 0 ||
    !["USD", "LBP"].includes(money.currency)
  ) {
    fail(
      400,
      `A valid positive ${field} in USD or LBP is required.`,
      `INVALID_${field.toUpperCase()}`,
    );
  }
  return { amount: money.amount, currency: money.currency };
};

const assertPermission = async (staffId, permission) => {
  ensureId(staffId, "staff_id");
  if (!(await hasStaffPermission(staffId, permission))) {
    fail(
      403,
      "You do not have permission to perform this refund action.",
      "REFUND_PERMISSION_DENIED",
    );
  }
};

const audit = (
  refund,
  { action, actorType, actorUser = null, actorStaff = null, reason = null },
) => {
  refund.auditHistory.push({
    action,
    actorType,
    actorUser,
    actorStaff,
    reason,
    occurredAt: new Date(),
  });
};

const withMongoTransaction = async (operation) => {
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

const inSession = (query, session) =>
  session && typeof query?.session === "function"
    ? query.session(session)
    : query;

const getPaymentForRefund = async (paymentId, userId, session = null) => {
  const query = Payment.findById(ensureId(paymentId, "payment_id"));
  const payment = await inSession(query, session);
  if (!payment) fail(404, "Payment not found.", "PAYMENT_NOT_FOUND");
  if (String(payment.user) !== String(ensureId(userId, "user_id"))) {
    fail(
      403,
      "You can only request a refund for your own payment.",
      "PAYMENT_OWNER_MISMATCH",
    );
  }
  if (payment.status !== PAYMENT_STATUSES.SUCCEEDED) {
    fail(
      409,
      "Only successful payments are eligible for a refund request.",
      "PAYMENT_NOT_REFUNDABLE",
    );
  }
  return payment;
};

const getRefund = async (refundId, session = null) => {
  ensureId(refundId, "refund_id");
  const query = Refund.findById(refundId);
  const refund = await inSession(query, session);
  if (!refund) fail(404, "Refund not found.", "REFUND_NOT_FOUND");
  return refund;
};

/** Create a user request, or append a justified resubmission to the existing rejected refund. */
export const createRefundRequest = async ({
  userId,
  paymentId,
  requestedAmount,
  reasonCode,
  reason,
}) => {
  const user = ensureId(userId, "user_id");
  const amount = ensureMoney(requestedAmount, "requested_amount");
  const normalizedReasonCode = ensureText(reasonCode, "reason_code", 80);
  const normalizedReason = ensureText(reason, "reason", 1000);

  try {
    return await withMongoTransaction(async (session) => {
      const payment = await getPaymentForRefund(paymentId, user, session);
      if (
        amount.currency !== payment.amount.currency ||
        amount.amount > payment.amount.amount
      ) {
        fail(
          400,
          "Requested refund must use the payment currency and cannot exceed the paid amount.",
          "INVALID_REFUND_AMOUNT",
        );
      }

      const existingQuery = Refund.findOne({ payment: payment._id });
      const existing = await inSession(existingQuery, session);
      if (existing) {
        if (String(payment.refund) !== String(existing._id)) {
          fail(
            409,
            "Payment and refund records are not linked consistently.",
            "PAYMENT_REFUND_LINK_INCONSISTENT",
          );
        }
        if (existing.status !== REFUND_STATUSES.REJECTED) {
          fail(
            409,
            "A refund request for this payment is already active or has been completed.",
            "REFUND_ALREADY_EXISTS",
          );
        }
        const hasNewReason =
          existing.reasonCode !== normalizedReasonCode ||
          existing.reason !== normalizedReason;
        if (!hasNewReason) {
          fail(
            409,
            "A new request after rejection must include a different reason. Evidence attachments are not available yet.",
            "REFUND_RESUBMISSION_REQUIRES_NEW_GROUNDS",
          );
        }
        // The original submission is already in requestHistory; append the new submission
        // rather than duplicating the previous request or overwriting its historical record.
        existing.requestHistory.push({
          requestedAmount: amount,
          reasonCode: normalizedReasonCode,
          reason: normalizedReason,
          submittedAt: new Date(),
          submittedByUser: user,
          submittedByStaff: null,
        });
        existing.requestedAmount = amount;
        existing.reasonCode = normalizedReasonCode;
        existing.reason = normalizedReason;
        existing.status = REFUND_STATUSES.PENDING;
        existing.approvedAmount = null;
        existing.decision = null;
        // Execution has not started for rejected requests; keep its historical counters intact.
        existing.execution.status = REFUND_EXECUTION_STATUSES.NOT_STARTED;
        existing.execution.wallet = null;
        existing.execution.transaction = null;
        existing.execution.completedAt = null;
        existing.execution.lastErrorCode = null;
        existing.execution.lastErrorMessage = null;
        audit(existing, {
          action: "request_resubmitted",
          actorType: "user",
          actorUser: user,
          reason: normalizedReason,
        });
        await existing.save({ session });
        return existing;
      }

      if (payment.refund) {
        fail(
          409,
          "A refund link already exists for this payment.",
          "REFUND_ALREADY_EXISTS",
        );
      }

      const refund = new Refund({
        payment: payment._id,
        user: payment.user,
        initiationType: REFUND_INITIATION_TYPES.USER_REQUEST,
        requestedByUser: user,
        requestedAmount: amount,
        reasonCode: normalizedReasonCode,
        reason: normalizedReason,
        status: REFUND_STATUSES.PENDING,
        requestHistory: [
          {
            requestedAmount: amount,
            reasonCode: normalizedReasonCode,
            reason: normalizedReason,
            submittedByUser: user,
          },
        ],
      });
      audit(refund, {
        action: "request_submitted",
        actorType: "user",
        actorUser: user,
        reason: normalizedReason,
      });
      await refund.save({ session });
      payment.refund = refund._id;
      await payment.save({ session });
      return refund;
    });
  } catch (error) {
    if (error?.code === 11000)
      fail(
        409,
        "A refund record already exists for this payment.",
        "REFUND_ALREADY_EXISTS",
      );
    throw error;
  }
};

/** Admin/Finance staff may create an administrative refund, but it still requires explicit approval. */
export const initiateAdministrativeRefund = async ({
  staffId,
  paymentId,
  requestedAmount,
  reasonCode,
  reason,
}) => {
  await assertPermission(staffId, REFUND_PERMISSIONS.INITIATE);
  const staff = ensureId(staffId, "staff_id");
  const amount = ensureMoney(requestedAmount, "requested_amount");
  const normalizedReasonCode = ensureText(reasonCode, "reason_code", 80);
  const normalizedReason = ensureText(reason, "reason", 1000);

  try {
    return await withMongoTransaction(async (session) => {
      const paymentQuery = Payment.findById(ensureId(paymentId, "payment_id"));
      const payment = await inSession(paymentQuery, session);
      if (!payment) fail(404, "Payment not found.", "PAYMENT_NOT_FOUND");
      if (payment.status !== PAYMENT_STATUSES.SUCCEEDED || payment.refund) {
        fail(
          409,
          "Only successful payments without an existing refund can be refunded.",
          "PAYMENT_NOT_REFUNDABLE",
        );
      }
      if (
        amount.currency !== payment.amount.currency ||
        amount.amount > payment.amount.amount
      ) {
        fail(
          400,
          "Administrative refund must use the payment currency and cannot exceed the paid amount.",
          "INVALID_REFUND_AMOUNT",
        );
      }

      const refund = new Refund({
        payment: payment._id,
        user: payment.user,
        initiationType: REFUND_INITIATION_TYPES.ADMIN_INITIATED,
        initiatedByStaff: staff,
        requestedAmount: amount,
        reasonCode: normalizedReasonCode,
        reason: normalizedReason,
        status: REFUND_STATUSES.PENDING,
      });
      audit(refund, {
        action: "administrative_refund_initiated",
        actorType: "staff",
        actorStaff: staff,
        reason: normalizedReason,
      });
      await refund.save({ session });
      payment.refund = refund._id;
      await payment.save({ session });
      return refund;
    });
  } catch (error) {
    if (error?.code === 11000)
      fail(
        409,
        "A refund record already exists for this payment.",
        "REFUND_ALREADY_EXISTS",
      );
    throw error;
  }
};

export const approveRefund = async ({
  staffId,
  refundId,
  approvedAmount,
  reason,
}) => {
  await assertPermission(staffId, REFUND_PERMISSIONS.APPROVE);
  const staff = ensureId(staffId, "staff_id");
  const amount = ensureMoney(approvedAmount, "approved_amount");
  const decisionReason = ensureText(reason, "decision_reason", 1000);
  return withMongoTransaction(async (session) => {
    const refund = await getRefund(refundId, session);
    if (
      refund.status !== REFUND_STATUSES.PENDING ||
      refund.decision ||
      refund.execution.status !== REFUND_EXECUTION_STATUSES.NOT_STARTED
    ) {
      fail(
        409,
        "Only a pending refund without a prior decision can be approved.",
        "REFUND_NOT_PENDING",
      );
    }
    if (
      amount.currency !== refund.requestedAmount.currency ||
      amount.amount > refund.requestedAmount.amount
    ) {
      fail(
        400,
        "Approved amount must use the requested currency and cannot exceed the requested amount.",
        "INVALID_APPROVED_AMOUNT",
      );
    }
    const decision = {
      decision: REFUND_DECISIONS.APPROVED,
      decidedByStaff: staff,
      decidedAt: new Date(),
      approvedAmount: amount,
      reason: decisionReason,
    };
    refund.approvedAmount = amount;
    refund.decision = decision;
    refund.decisionHistory.push(decision);
    refund.status = REFUND_STATUSES.APPROVED;
    refund.execution.status = REFUND_EXECUTION_STATUSES.PENDING;
    audit(refund, {
      action: "refund_approved",
      actorType: "staff",
      actorStaff: staff,
      reason: decisionReason,
    });
    await refund.save({ session });
    return refund;
  });
};

export const rejectRefund = async ({ staffId, refundId, reason }) => {
  await assertPermission(staffId, REFUND_PERMISSIONS.REJECT);
  const staff = ensureId(staffId, "staff_id");
  const decisionReason = ensureText(reason, "decision_reason", 1000);
  return withMongoTransaction(async (session) => {
    const refund = await getRefund(refundId, session);
    if (
      refund.status !== REFUND_STATUSES.PENDING ||
      refund.decision ||
      refund.execution.status !== REFUND_EXECUTION_STATUSES.NOT_STARTED
    ) {
      fail(
        409,
        "Only a pending refund without a prior decision can be rejected.",
        "REFUND_NOT_PENDING",
      );
    }
    const decision = {
      decision: REFUND_DECISIONS.REJECTED,
      decidedByStaff: staff,
      decidedAt: new Date(),
      approvedAmount: null,
      reason: decisionReason,
    };
    refund.decision = decision;
    refund.decisionHistory.push(decision);
    refund.status = REFUND_STATUSES.REJECTED;
    audit(refund, {
      action: "refund_rejected",
      actorType: "staff",
      actorStaff: staff,
      reason: decisionReason,
    });
    await refund.save({ session });
    return refund;
  });
};

export const cancelRefundRequest = async ({
  userId,
  refundId,
  reason = "Cancelled by the requesting user.",
}) => {
  const user = ensureId(userId, "user_id");
  const cancellationReason = ensureText(reason, "reason", 1000);
  return withMongoTransaction(async (session) => {
    const refund = await getRefund(refundId, session);
    if (
      String(refund.user) !== String(user) ||
      refund.initiationType !== REFUND_INITIATION_TYPES.USER_REQUEST
    ) {
      fail(
        403,
        "You can only cancel your own user-submitted refund request.",
        "REFUND_OWNER_MISMATCH",
      );
    }
    if (
      refund.status !== REFUND_STATUSES.PENDING ||
      refund.decision ||
      refund.execution.status !== REFUND_EXECUTION_STATUSES.NOT_STARTED
    ) {
      fail(
        409,
        "A refund can only be cancelled while pending and before a decision or execution.",
        "REFUND_NOT_CANCELLABLE",
      );
    }
    refund.status = REFUND_STATUSES.CANCELLED;
    refund.cancelledAt = new Date();
    refund.cancelledByUser = user;
    audit(refund, {
      action: "request_cancelled",
      actorType: "user",
      actorUser: user,
      reason: cancellationReason,
    });
    await refund.save({ session });
    return refund;
  });
};

/** Internal staff notes are audit events; they do not alter refund state or authorize decisions. */
export const addRefundNote = async ({ staffId, refundId, note }) => {
  await assertPermission(staffId, REFUND_PERMISSIONS.NOTE);
  const staff = ensureId(staffId, "staff_id");
  const refund = await getRefund(refundId);
  audit(refund, {
    action: "staff_note_added",
    actorType: "staff",
    actorStaff: staff,
    reason: ensureText(note, "note", 1000),
  });
  await refund.save();
  return refund;
};

export const getRefundById = async ({ staffId, refundId }) => {
  await assertPermission(staffId, REFUND_PERMISSIONS.VIEW);
  return getRefund(refundId);
};

export const listRefunds = async ({
  staffId,
  filter = {},
  page = 1,
  limit = 20,
}) => {
  await assertPermission(staffId, REFUND_PERMISSIONS.VIEW);
  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 100
  ) {
    fail(
      400,
      "Page must be positive and limit must be between 1 and 100.",
      "INVALID_PAGINATION",
    );
  }
  const allowedStatuses = Object.values(REFUND_STATUSES);
  const query = {};
  if (filter.status !== undefined) {
    if (!allowedStatuses.includes(filter.status))
      fail(400, "Invalid refund status filter.", "INVALID_REFUND_STATUS");
    query.status = filter.status;
  }
  if (filter.userId !== undefined)
    query.user = ensureId(filter.userId, "user_id");
  const [items, total] = await Promise.all([
    Refund.find(query)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Refund.countDocuments(query),
  ]);
  return {
    items,
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  };
};

const synchronizeFullyRefundedInvoice = async ({
  payment,
  refund,
  session,
}) => {
  const invoice = await Invoice.findById(payment.invoice).session(session);

  if (!invoice) {
    throw new AppError(
      404,
      "Invoice associated with the refunded payment was not found.",
      "INVOICE_NOT_FOUND",
    );
  }

  const payments = await Payment.find({
    invoice: invoice._id,
  }).session(session);

  const totalRefundedAmount = payments.reduce((total, currentPayment) => {
    const refundedAmount = currentPayment.refundedAmount?.amount ?? 0;

    if (refundedAmount === 0) {
      return total;
    }

    if (currentPayment.refundedAmount.currency !== invoice.total.currency) {
      throw new AppError(
        409,
        "Payment refund currency does not match invoice currency.",
        "REFUND_CURRENCY_MISMATCH",
      );
    }

    return total + refundedAmount;
  }, 0);

  if (totalRefundedAmount < invoice.total.amount) {
    return false;
  }

  if (totalRefundedAmount > invoice.total.amount) {
    throw new AppError(
      409,
      "Total refunded amount exceeds invoice total.",
      "INVOICE_REFUND_AMOUNT_EXCEEDED",
    );
  }

  invoice.status = INVOICE_STATUSES.REFUNDED;
  await invoice.save({ session });

  const subscriptions = await Subscription.find({
    invoice_id: invoice._id,
  }).session(session);

  for (const subscription of subscriptions) {
    if (subscription.status === SUBSCRIPTION_STATUSES.REFUNDED) {
      continue;
    }

    subscription.status = SUBSCRIPTION_STATUSES.REFUNDED;

    subscription.refund = {
      refund_id: refund._id,
      refunded_at: new Date(),
      reason: refund.reason,
    };

    await subscription.save({ session });
  }

  return true;
};

/**
 * Executes an approved refund into the user's wallet. The ledger credit, wallet balance,
 * payment refund totals and refund completion are committed atomically.
 */

export const executeApprovedRefund = async ({ refundId }) => {
  const id = ensureId(refundId, "refund_id");
  const session = await mongoose.startSession();

  // creditWallet normalizes this key to:
  // wallet:credit:refund:<refundId>:wallet-credit
  const inputIdempotencyKey = `refund:${id}:wallet-credit`;
  const idempotencyKey = `wallet:credit:${inputIdempotencyKey}`;

  // Previous versions stored the unnormalized key.
  const legacyIdempotencyKey = inputIdempotencyKey;

  let result;
  let executionError;

  try {
    await session.withTransaction(async () => {
      const refund = await Refund.findById(id).session(session);

      if (!refund) {
        fail(404, "Refund not found.", "REFUND_NOT_FOUND");
      }

      if (refund.status === REFUND_STATUSES.COMPLETED) {
        result = refund;
        return;
      }

      if (
        refund.status !== REFUND_STATUSES.APPROVED ||
        !refund.approvedAmount
      ) {
        fail(
          409,
          "Only an approved refund can be executed.",
          "REFUND_NOT_APPROVED",
        );
      }

      // Reconcile transactions created by either the old or new implementation.
      const existingTransaction = await Transaction.findOne({
        idempotencyKey: {
          $in: [idempotencyKey, legacyIdempotencyKey],
        },
      }).session(session);

      if (existingTransaction) {
        const wallet = await Wallet.findById(
          existingTransaction.wallet,
        ).session(session);

        if (!wallet) {
          fail(
            500,
            "Existing refund ledger entry has no wallet.",
            "REFUND_LEDGER_INCONSISTENT",
          );
        }

        const transactionIsConsistent =
          existingTransaction.source === TRANSACTION_SOURCES.REFUND &&
          existingTransaction.type === TRANSACTION_TYPES.CREDIT &&
          String(existingTransaction.referenceId) === String(refund._id) &&
          existingTransaction.amount?.amount === refund.approvedAmount.amount &&
          existingTransaction.amount?.currency ===
            refund.approvedAmount.currency &&
          String(wallet.user) === String(refund.user) &&
          wallet.currency === refund.approvedAmount.currency;

        if (!transactionIsConsistent) {
          fail(
            500,
            "Existing refund ledger entry does not match the approved refund.",
            "REFUND_LEDGER_INCONSISTENT",
          );
        }

        const payment = await Payment.findById(refund.payment).session(session);

        if (!payment) {
          fail(404, "Payment not found.", "PAYMENT_NOT_FOUND");
        }

        payment.refundedAmount = {
          amount: refund.approvedAmount.amount,
          currency: refund.approvedAmount.currency,
        };

        payment.status =
          refund.approvedAmount.amount === payment.amount.amount
            ? PAYMENT_STATUSES.REFUNDED
            : PAYMENT_STATUSES.PARTIALLY_REFUNDED;

        payment.refundedAt = existingTransaction.createdAt ?? new Date();
        payment.refund = refund._id;

        await payment.save({ session });
        await synchronizeFullyRefundedInvoice({
          payment,
          refund,
          session,
        });

        refund.execution = {
          ...refund.execution.toObject(),
          status: REFUND_EXECUTION_STATUSES.COMPLETED,
          wallet: wallet._id,
          transaction: existingTransaction._id,
          idempotencyKey,
          attempts: (refund.execution.attempts ?? 0) + 1,
          lastAttemptAt: new Date(),
          completedAt: new Date(),
          lastErrorCode: null,
          lastErrorMessage: null,
        };

        refund.status = REFUND_STATUSES.COMPLETED;

        audit(refund, {
          action: "wallet_refund_reconciled",
          actorType: "system",
        });

        await refund.save({ session });

        result = refund;
        return;
      }

      const payment = await Payment.findById(refund.payment).session(session);

      if (!payment) {
        fail(404, "Payment not found.", "PAYMENT_NOT_FOUND");
      }

      if (
        payment.status !== PAYMENT_STATUSES.SUCCEEDED ||
        payment.refund?.toString() !== refund._id.toString()
      ) {
        fail(
          409,
          "Payment is no longer eligible for this refund execution.",
          "PAYMENT_REFUND_STATE_CONFLICT",
        );
      }

      if (
        payment.amount.currency !== refund.approvedAmount.currency ||
        refund.approvedAmount.amount > payment.amount.amount
      ) {
        fail(
          409,
          "Approved refund amount is inconsistent with the original payment.",
          "REFUND_AMOUNT_CONFLICT",
        );
      }

      // Wallet Service owns all wallet balance mutations and ledger creation.
      const { wallet, transaction } = await creditWallet({
        userId: refund.user,
        amount: {
          amount: refund.approvedAmount.amount,
          currency: refund.approvedAmount.currency,
        },
        source: TRANSACTION_SOURCES.REFUND,
        referenceId: refund._id,
        idempotencyKey: inputIdempotencyKey,
        description: `Refund for payment ${payment._id}`,
        session,
      });

      payment.refundedAmount = {
        amount: refund.approvedAmount.amount,
        currency: refund.approvedAmount.currency,
      };

      payment.status =
        refund.approvedAmount.amount === payment.amount.amount
          ? PAYMENT_STATUSES.REFUNDED
          : PAYMENT_STATUSES.PARTIALLY_REFUNDED;

      payment.refundedAt = new Date();
      payment.refund = refund._id;

      await payment.save({ session });
      await synchronizeFullyRefundedInvoice({
        payment,
        refund,
        session,
      });
      refund.execution = {
        ...refund.execution.toObject(),
        status: REFUND_EXECUTION_STATUSES.COMPLETED,
        wallet: wallet._id,
        transaction: transaction._id,
        idempotencyKey,
        attempts: (refund.execution.attempts ?? 0) + 1,
        lastAttemptAt: new Date(),
        completedAt: new Date(),
        lastErrorCode: null,
        lastErrorMessage: null,
      };

      refund.status = REFUND_STATUSES.COMPLETED;

      audit(refund, {
        action: "wallet_refund_completed",
        actorType: "system",
      });

      await refund.save({ session });

      result = refund;
    });
  } catch (error) {
    executionError = error;
  } finally {
    await session.endSession();
  }

  if (executionError) {
    // Record the failed attempt outside the aborted transaction.
    // The refund approval remains intact.
    try {
      const refund = await Refund.findById(id);

      if (
        refund &&
        refund.status === REFUND_STATUSES.APPROVED &&
        refund.execution.status !== REFUND_EXECUTION_STATUSES.COMPLETED
      ) {
        refund.execution.status = REFUND_EXECUTION_STATUSES.FAILED;
        refund.execution.idempotencyKey = idempotencyKey;
        refund.execution.attempts = (refund.execution.attempts ?? 0) + 1;
        refund.execution.lastAttemptAt = new Date();
        refund.execution.lastErrorCode = executionError.code
          ? String(executionError.code)
          : "REFUND_EXECUTION_FAILED";
        refund.execution.lastErrorMessage = String(
          executionError.message ?? "Refund execution failed.",
        ).slice(0, 500);

        audit(refund, {
          action: "wallet_refund_execution_failed",
          actorType: "system",
          reason: refund.execution.lastErrorMessage,
        });

        await refund.save();
      }
    } catch {
      // Preserve the original execution error.
    }

    throw executionError;
  }

  return result;
};

export const retryFailedRefundExecution = async ({ refundId }) => {
  const refund = await getRefund(refundId);
  if (
    refund.status !== REFUND_STATUSES.APPROVED ||
    refund.execution.status !== REFUND_EXECUTION_STATUSES.FAILED
  ) {
    fail(
      409,
      "Only an approved refund with a failed execution can be retried.",
      "REFUND_NOT_RETRYABLE",
    );
  }
  return executeApprovedRefund({ refundId });
};
