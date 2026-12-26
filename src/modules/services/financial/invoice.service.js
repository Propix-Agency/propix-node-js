import mongoose from "mongoose";
import { randomUUID } from "node:crypto";

import Coupon from "../../models/financial/coupon.model.js";
import Invoice from "../../models/financial/invoice.model.js";

import Pricing from "../../models/financial/pricing.model.js";
import SubscriptionPlan from "../../models/subscription/subscriptionPlan.model.js";
import UserSetting from "../../models/personas/users/user/user.setting.js";

import {
  cloneLocalizedValue,
  buildSubscriptionEntitlementsSnapshot,
} from "../subscription/subscriptionSnapshot.service.js";


import {
  reserveCouponForInvoice,
  releaseCouponReservation,
} from "./coupon.service.js";

import {
  COUPON_TYPES,
  CURRENCIES,
  FINANCIAL_DEFAULTS,
  INVOICE_STATUSES,
  PRICING_TARGETS,
  PRICING_TYPES,
} from "../../models/financial/financial.constants.js";

import { getActivePricingForTarget } from "./pricing.service.js";

import { AppError } from "../../../middlewares/errorHandling/appError.js";

import { PROPERTY_PURPOSES } from "../../models/property/property.constants.js";

import { getPropertyById } from "../property/property.service.js";

const { isValidObjectId } = mongoose;

const ALLOWED_CREATE_FIELDS = new Set([
  "userId",
  "items",
  "currency",
  "couponCode",
  "dueDate",
  "expiresAt",
  "notes",
  "metadata",
  "session",
  "checkoutIdempotencyKey",
  "checkoutRequestHash",
]);

const ALLOWED_ITEM_FIELDS = new Set([
  "description",
  "target",
  "quantity",
  "referenceId",
  "purposeType",
]);

function assertObject(value, message = "Invalid request data.") {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new AppError(400, message, "INVALID_INPUT");
  }
}

function assertAllowedFields(data, allowedFields) {
  const unknownFields = Object.keys(data).filter(
    (field) => !allowedFields.has(field),
  );

  if (unknownFields.length > 0) {
    throw new AppError(
      400,
      `Unsupported fields: ${unknownFields.join(", ")}`,
      "UNSUPPORTED_FIELDS",
    );
  }
}

function assertObjectId(value, fieldName) {
  if (!isValidObjectId(value)) {
    throw new AppError(
      400,
      `${fieldName} must be a valid ObjectId.`,
      "INVALID_OBJECT_ID",
    );
  }
}

function assertActiveTransactionSession(session) {
  if (session == null) {
    return;
  }

  if (typeof session.inTransaction !== "function") {
    throw new AppError(
      400,
      "A valid MongoDB transaction session is required.",
      "TRANSACTION_SESSION_REQUIRED",
    );
  }

  if (!session.inTransaction()) {
    throw new AppError(
      409,
      "Invoice creation must run inside an active transaction.",
      "TRANSACTION_NOT_ACTIVE",
    );
  }
}

function assertCurrency(currency) {
  if (!CURRENCIES.includes(currency)) {
    throw new AppError(
      400,
      "Unsupported invoice currency.",
      "INVALID_CURRENCY",
    );
  }
}

function assertSafeInteger(value, fieldName, minimum = 0) {
  if (!Number.isSafeInteger(value) || value < minimum) {
    throw new AppError(
      400,
      `${fieldName} must be a valid integer.`,
      "INVALID_AMOUNT",
    );
  }
}

function createMoney(amount, currency) {
  assertSafeInteger(amount, "Money amount");

  return { amount, currency };
}

function calculatePercentage(amount, rateBps) {
  assertSafeInteger(amount, "Base amount");
  assertSafeInteger(rateBps, "Percentage rate", 1);

  const result = (BigInt(amount) * BigInt(rateBps) + 5000n) / 10000n;

  const calculatedAmount = Number(result);

  if (!Number.isSafeInteger(calculatedAmount)) {
    throw new AppError(
      400,
      "Calculated amount exceeds the supported safe integer range.",
      "AMOUNT_OVERFLOW",
    );
  }

  return calculatedAmount;
}

function generateInvoiceNumber(date = new Date()) {
  const datePart = [
    date.getUTCFullYear(),
    String(date.getUTCMonth() + 1).padStart(2, "0"),
    String(date.getUTCDate()).padStart(2, "0"),
  ].join("");

  const uniquePart = randomUUID()
    .replaceAll("-", "")
    .slice(0, 16)
    .toUpperCase();

  return `INV-${datePart}-${uniquePart}`;
}

function normalizeCouponCode(code) {
  if (typeof code !== "string" || !code.trim()) {
    throw new AppError(
      400,
      "Coupon code must be a non-empty string.",
      "INVALID_COUPON_CODE",
    );
  }

  return code.trim().toUpperCase();
}

function assertCheckoutIdempotencyData({
  checkoutIdempotencyKey,
  checkoutRequestHash,
}) {
  const hasKey = checkoutIdempotencyKey != null;
  const hasHash = checkoutRequestHash != null;

  if (hasKey !== hasHash) {
    throw new AppError(
      400,
      "Checkout idempotency key and request hash must be provided together.",
      "INVALID_CHECKOUT_IDEMPOTENCY_DATA",
    );
  }

  if (!hasKey) {
    return {
      checkoutIdempotencyKey: null,
      checkoutRequestHash: null,
    };
  }

  if (
    typeof checkoutIdempotencyKey !== "string" ||
    !checkoutIdempotencyKey.trim() ||
    checkoutIdempotencyKey.trim().length > 150
  ) {
    throw new AppError(
      400,
      "A valid checkout idempotency key is required.",
      "INVALID_CHECKOUT_IDEMPOTENCY_KEY",
    );
  }

  if (
    typeof checkoutRequestHash !== "string" ||
    !/^[a-f0-9]{64}$/i.test(checkoutRequestHash)
  ) {
    throw new AppError(
      400,
      "A valid SHA-256 checkout request hash is required.",
      "INVALID_CHECKOUT_REQUEST_HASH",
    );
  }

  return {
    checkoutIdempotencyKey: checkoutIdempotencyKey.trim(),
    checkoutRequestHash: checkoutRequestHash.toLowerCase(),
  };
}

async function resolvePropertyListingBase({
  referenceId,
  purposeType,
  currency,
  session,
}) {
  assertObjectId(referenceId, "Property ID");

  if (!PROPERTY_PURPOSES.includes(purposeType)) {
    throw new AppError(
      400,
      "A valid property purpose is required.",
      "INVALID_PROPERTY_PURPOSE",
    );
  }

  const property = await getPropertyById(
    referenceId,
    session ? { session } : {},
  );

  const purpose = property.purposes.find((item) => item.type === purposeType);

  if (!purpose) {
    throw new AppError(
      400,
      "The selected purpose does not exist on this property.",
      "PROPERTY_PURPOSE_NOT_FOUND",
    );
  }

  const money = purpose.pricing?.money;

  if (!money) {
    throw new AppError(
      400,
      "The selected property purpose has no price.",
      "PROPERTY_PRICE_NOT_FOUND",
    );
  }

  if (money.currency !== currency) {
    throw new AppError(
      400,
      "Property price currency does not match invoice currency.",
      "PROPERTY_CURRENCY_MISMATCH",
    );
  }

  return {
    property,
    purpose,
    baseAmount: money.amount,
  };
}

async function resolveSubscriptionPlanPricing({
  referenceId,
  currency,
  at,
  session,
}) {
  if (!referenceId) {
    throw new AppError(
      400,
      "A subscription plan reference ID is required.",
      "SUBSCRIPTION_PLAN_REFERENCE_REQUIRED",
    );
  }

  let planQuery = SubscriptionPlan.findById(referenceId);

  if (session) {
    planQuery = planQuery.session(session);
  }

  const plan = await planQuery;

  if (!plan) {
    throw new AppError(
      404,
      "Subscription plan was not found.",
      "SUBSCRIPTION_PLAN_NOT_FOUND",
    );
  }

  if (plan.is_active !== true) {
    throw new AppError(
      409,
      "Subscription plan is not active.",
      "SUBSCRIPTION_PLAN_INACTIVE",
    );
  }

  if (!isValidObjectId(plan.pricing_id)) {
    throw new AppError(
      409,
      "Subscription plan has an invalid pricing reference.",
      "SUBSCRIPTION_PLAN_PRICING_INVALID",
    );
  }

  if (plan.is_admin_only === true) {
    throw new AppError(
      403,
      "Admin-only subscription plans cannot be purchased.",
      "SUBSCRIPTION_PLAN_NOT_PURCHASABLE",
    );
  }

  let pricingQuery = Pricing.findById(plan.pricing_id);

  if (session) {
    pricingQuery = pricingQuery.session(session);
  }

  const pricing = await pricingQuery;

  if (!pricing) {
    throw new AppError(
      404,
      "Subscription plan pricing rule was not found.",
      "SUBSCRIPTION_PLAN_PRICING_NOT_FOUND",
    );
  }

  if (
    pricing.target !== PRICING_TARGETS.SUBSCRIPTION_PLAN ||
    pricing.type !== PRICING_TYPES.FIXED ||
    pricing.isActive !== true
  ) {
    throw new AppError(
      409,
      "Subscription plan pricing rule is invalid or inactive.",
      "SUBSCRIPTION_PLAN_PRICING_INVALID",
    );
  }

  if (pricing.currency !== currency) {
    throw new AppError(
      409,
      "Subscription plan pricing currency does not match invoice currency.",
      "PRICING_CURRENCY_MISMATCH",
    );
  }

  const effectiveFrom = pricing.effectiveFrom;
  const effectiveUntil = pricing.effectiveUntil;

  if (
    !(effectiveFrom instanceof Date) ||
    Number.isNaN(effectiveFrom.getTime()) ||
    effectiveFrom > at ||
    (effectiveUntil !== null &&
      effectiveUntil !== undefined &&
      (!(effectiveUntil instanceof Date) ||
        Number.isNaN(effectiveUntil.getTime()) ||
        effectiveUntil <= at))
  ) {
    throw new AppError(
      409,
      "Subscription plan pricing rule is outside its effective period.",
      "SUBSCRIPTION_PLAN_PRICING_NOT_EFFECTIVE",
    );
  }

  return { plan, pricing };
}

function getSubscriptionPlanName(plan, language) {
  const localizedName = plan?.name;

  const name =
    typeof localizedName?.get === "function"
      ? localizedName.get(language)
      : localizedName?.[language];

  if (typeof name !== "string" || !name.trim()) {
    throw new AppError(
      500,
      `Subscription plan name is missing for language "${language}".`,
      "SUBSCRIPTION_PLAN_NAME_TRANSLATION_MISSING",
    );
  }

  return name.trim();
}

function buildSubscriptionPricingSnapshot(pricing) {
  return {
    pricing_id: pricing._id,
    code: pricing.code,
    name: pricing.name,
    target: pricing.target,
    type: pricing.type,
    amount: pricing.amount,
    currency: pricing.currency,
    interval: pricing.interval,
    duration_days: pricing.durationDays ?? null,
    free_trial_days: pricing.freeTrialDays ?? 0,
  };
}

async function calculateInvoiceItem(
  item,
  currency,
  at,
  session,
  language = "ar"
) {
  assertObject(item, "Each invoice item must be an object.");
  assertAllowedFields(item, ALLOWED_ITEM_FIELDS);

  if (!Object.values(PRICING_TARGETS).includes(item.target)) {
    throw new AppError(
      400,
      "Invalid invoice item target.",
      "INVALID_PRICING_TARGET",
    );
  }

const isPropertyListing =
  item.target === PRICING_TARGETS.PROPERTY_LISTING;

const isSubscriptionPlan =
  item.target === PRICING_TARGETS.SUBSCRIPTION_PLAN;

if (
  !isPropertyListing &&
  !isSubscriptionPlan &&
  (typeof item.description !== "string" || !item.description.trim())
) {
    throw new AppError(
      400,
      "Invoice item description is required.",
      "INVALID_ITEM_DESCRIPTION",
    );
  }

const quantity = item.quantity ?? 1;

assertSafeInteger(quantity, "Quantity", 1);

if (isSubscriptionPlan && quantity !== 1) {
  throw new AppError(
    400,
    "Subscription plan items must have a quantity of exactly one.",
    "SUBSCRIPTION_PLAN_QUANTITY_INVALID",
  );
}

  if (item.referenceId != null && !isValidObjectId(item.referenceId)) {
    throw new AppError(
      400,
      "Invalid invoice item reference ID.",
      "INVALID_REFERENCE_ID",
    );
  }



  let propertyContext = null;
  let subscriptionPlanContext = null;

  if (isPropertyListing) {
    propertyContext = await resolvePropertyListingBase({
      referenceId: item.referenceId,
      purposeType: item.purposeType,
      currency,
      session,
    });
  } else if (item.purposeType != null) {
    throw new AppError(
      400,
      "Purpose type is only supported for property listing items.",
      "UNEXPECTED_PURPOSE_TYPE",
    );
  }

  if (isSubscriptionPlan) {
    subscriptionPlanContext = await resolveSubscriptionPlanPricing({
      referenceId: item.referenceId,
      currency,
      at,
      session,
    });
  }



  const pricing = subscriptionPlanContext
    ? subscriptionPlanContext.pricing
    : await getActivePricingForTarget(item.target, {
        currency,
        at,
        ...(session ? { session } : {}),
      });

      let subscriptionSnapshot = null;

      if (subscriptionPlanContext) {
        const { plan } = subscriptionPlanContext;

        const entitlementsSnapshot =
          await buildSubscriptionEntitlementsSnapshot(plan, session);

        subscriptionSnapshot = {
          plan_snapshot: {
            plan_id: plan._id,
            category_id: plan.category_id,
            name: cloneLocalizedValue(plan.name),
            description: cloneLocalizedValue(plan.description),
            slug: plan.slug,
            is_admin_only: plan.is_admin_only,
            pricing_snapshot: buildSubscriptionPricingSnapshot(pricing),
          },

          entitlements_snapshot: entitlementsSnapshot,
        };
      }

  let unitAmount;

  if (pricing.type === PRICING_TYPES.FIXED) {
    unitAmount = pricing.amount;
  } else if (pricing.type === PRICING_TYPES.PERCENTAGE) {
    if (!propertyContext) {
      throw new AppError(
        400,
        "Percentage pricing requires a supported trusted pricing source.",
        "PRICING_BASE_SOURCE_NOT_SUPPORTED",
      );
    }

    unitAmount = calculatePercentage(
      propertyContext.baseAmount,
      pricing.rateBps,
    );

    if (pricing.minimumAmount != null) {
      unitAmount = Math.max(unitAmount, pricing.minimumAmount);
    }

    if (pricing.maximumAmount != null) {
      unitAmount = Math.min(unitAmount, pricing.maximumAmount);
    }
  } else {
    throw new AppError(
      400,
      "Unsupported pricing type.",
      "UNSUPPORTED_PRICING_TYPE",
    );
  }

  assertSafeInteger(unitAmount, "Unit price");

  const totalAmount = unitAmount * quantity;

  assertSafeInteger(totalAmount, "Item total");

  return {
    description: propertyContext
      ? `${propertyContext.property.title} - ${item.purposeType} listing fee`
      : subscriptionPlanContext
        ? getSubscriptionPlanName(subscriptionPlanContext.plan, language)
        : item.description.trim(),

    purposeType: propertyContext ? item.purposeType : null,
    pricing: pricing._id,
    quantity,
    unitPrice: createMoney(unitAmount, currency),
    total: createMoney(totalAmount, currency),
    target: item.target,
    referenceId: item.referenceId ?? null,

    ...(subscriptionSnapshot ? { subscriptionSnapshot } : {}),
  };
}

async function calculateCouponDiscount({
  couponCode,
  items,
  currency,
  at,
  session,
}) {
  if (couponCode == null) {
    return {
      coupon: null,
      couponSnapshot: null,
      discountAmount: 0,
    };
  }

  const code = normalizeCouponCode(couponCode);

  let couponQuery = Coupon.findOne({ code });

  if (session) {
    couponQuery = couponQuery.session(session);
  }

  const coupon = await couponQuery;

  if (!coupon) {
    throw new AppError(404, "Coupon not found.", "COUPON_NOT_FOUND");
  }

  if (!coupon.isActive) {
    throw new AppError(400, "Coupon is inactive.", "COUPON_INACTIVE");
  }

  if (coupon.validFrom > at) {
    throw new AppError(400, "Coupon is not active yet.", "COUPON_NOT_STARTED");
  }

  if (coupon.validUntil && coupon.validUntil <= at) {
    throw new AppError(400, "Coupon has expired.", "COUPON_EXPIRED");
  }

  if (
    coupon.usageLimit != null &&
    coupon.usageCount + (coupon.reservedUsageCount ?? 0) >= coupon.usageLimit
  ) {
    throw new AppError(
      400,
      "Coupon usage limit has been reached.",
      "COUPON_USAGE_LIMIT_REACHED",
    );
  }

  if (coupon.currency !== currency) {
    throw new AppError(
      400,
      "Coupon currency does not match invoice currency.",
      "COUPON_CURRENCY_MISMATCH",
    );
  }

  const applicableTargets = coupon.applicableTargets ?? [];

  const eligibleItems =
    applicableTargets.length === 0
      ? items
      : items.filter((item) => applicableTargets.includes(item.target));

  if (eligibleItems.length === 0) {
    throw new AppError(
      400,
      "Coupon does not apply to any invoice item.",
      "COUPON_NO_ELIGIBLE_ITEMS",
    );
  }

  const eligibleSubtotal = eligibleItems.reduce((sum, item) => {
    const nextTotal = sum + item.total.amount;

    assertSafeInteger(nextTotal, "Eligible subtotal");

    return nextTotal;
  }, 0);

  if (eligibleSubtotal < coupon.minimumPurchase) {
    throw new AppError(
      400,
      "Eligible items do not meet the coupon minimum purchase.",
      "COUPON_MINIMUM_PURCHASE",
    );
  }

  let discountAmount;

  if (coupon.type === COUPON_TYPES.PERCENTAGE) {
    discountAmount = calculatePercentage(
      eligibleSubtotal,
      coupon.discountRateBps,
    );

    if (coupon.maximumDiscount != null) {
      discountAmount = Math.min(discountAmount, coupon.maximumDiscount);
    }
  } else if (coupon.type === COUPON_TYPES.FIXED) {
    discountAmount = coupon.discountAmount;

    if (coupon.maximumDiscount != null) {
      discountAmount = Math.min(discountAmount, coupon.maximumDiscount);
    }
  } else {
    throw new AppError(
      400,
      "Unsupported coupon type.",
      "UNSUPPORTED_COUPON_TYPE",
    );
  }

  discountAmount = Math.min(discountAmount, eligibleSubtotal);

  assertSafeInteger(discountAmount, "Coupon discount");

  return {
    coupon: coupon._id,

    couponSnapshot: {
      code: coupon.code,
      type: coupon.type,

      ...(coupon.type === COUPON_TYPES.PERCENTAGE
        ? {
            discountRateBps: coupon.discountRateBps,
          }
        : {
            discountAmount: createMoney(coupon.discountAmount, coupon.currency),
          }),
    },

    discountAmount,
  };
}

function handleInvoiceDuplicateKey(error) {
  if (error?.code !== 11000) {
    throw error;
  }

  if (
    error?.keyPattern?.checkoutIdempotencyKey ||
    error?.message?.includes("invoice_checkout_idempotency_unique")
  ) {
    throw new AppError(
      409,
      "This checkout idempotency key has already been used.",
      "CHECKOUT_IDEMPOTENCY_CONFLICT",
    );
  }

  if (
    error?.keyPattern?.invoiceNumber ||
    error?.message?.includes("invoiceNumber")
  ) {
    throw new AppError(
      409,
      "Invoice number conflict. Please retry.",
      "INVOICE_NUMBER_CONFLICT",
    );
  }

  throw error;
}

async function findInvoiceById(invoiceId, session = null) {
  assertObjectId(invoiceId, "Invoice ID");

  let query = Invoice.findById(invoiceId);

  if (session && typeof query.session === "function") {
    query = query.session(session);
  }

  const invoice = await query;

  if (!invoice) {
    throw new AppError(404, "Invoice not found.", "INVOICE_NOT_FOUND");
  }

  return invoice;
}

export async function createInvoice(data = {}) {
  assertObject(data);
  assertAllowedFields(data, ALLOWED_CREATE_FIELDS);

  const {
    userId,
    items,
    couponCode,
    dueDate = null,
    expiresAt = null,
    notes,
    metadata,
    session,
    checkoutIdempotencyKey,
    checkoutRequestHash,
  } = data;

  assertActiveTransactionSession(session);

  const checkoutData = assertCheckoutIdempotencyData({
    checkoutIdempotencyKey,
    checkoutRequestHash,
  });

  const currency = data.currency ?? FINANCIAL_DEFAULTS.DEFAULT_CURRENCY;

  assertObjectId(userId, "User ID");
  assertCurrency(currency);

  if (!Array.isArray(items) || items.length === 0) {
    throw new AppError(
      400,
      "An invoice must contain at least one item.",
      "INVOICE_ITEMS_REQUIRED",
    );
  }

  const now = new Date();

  if (dueDate != null) {
    if (
      !(dueDate instanceof Date) ||
      Number.isNaN(dueDate.getTime()) ||
      dueDate < now
    ) {
      throw new AppError(400, "Invalid invoice due date.", "INVALID_DUE_DATE");
    }
  }

  if (expiresAt != null) {
    if (
      !(expiresAt instanceof Date) ||
      Number.isNaN(expiresAt.getTime()) ||
      expiresAt <= now
    ) {
      throw new AppError(
        400,
        "Invalid invoice expiration date.",
        "INVALID_EXPIRATION_DATE",
      );
    }
  }

  const hasCoupon =
    typeof couponCode === "string" && couponCode.trim().length > 0;

  if (hasCoupon && !session) {
    throw new AppError(
      400,
      "An active MongoDB transaction session is required when creating an invoice with a coupon.",
      "TRANSACTION_SESSION_REQUIRED",
    );
  }

  const effectiveExpiresAt =
    expiresAt ??
    (hasCoupon ? new Date(now.getTime() + 24 * 60 * 60 * 1000) : null);

  if (effectiveExpiresAt && dueDate && effectiveExpiresAt < dueDate) {
    throw new AppError(
      400,
      "Invoice expiration date cannot be earlier than due date.",
      "EXPIRATION_BEFORE_DUE_DATE",
    );
  }

  if (notes != null && (typeof notes !== "string" || notes.length > 1000)) {
    throw new AppError(
      400,
      "Invoice notes must be a string of at most 1000 characters.",
      "INVALID_INVOICE_NOTES",
    );
  }

const hasSubscriptionPlan = items.some(
  (item) => item?.target === PRICING_TARGETS.SUBSCRIPTION_PLAN,
);

let language = "en";

if (hasSubscriptionPlan) {
  let userSettingQuery = UserSetting.findOne({
    user_id: userId,
  });

  if (session) {
    userSettingQuery = userSettingQuery.session(session);
  }

  const userSetting = await userSettingQuery;

  language = userSetting?.language ?? "ar";
}

const invoiceItems = [];

for (const item of items) {
  invoiceItems.push(
    await calculateInvoiceItem(item, currency, now, session, language),
  );
}

  const subtotalAmount = invoiceItems.reduce(
    (sum, item) => sum + item.total.amount,
    0,
  );

  assertSafeInteger(subtotalAmount, "Invoice subtotal");

  const couponResult = await calculateCouponDiscount({
    couponCode,
    items: invoiceItems,
    currency,
    at: now,
    session,
  });

  const taxAmount = 0;

  const totalAmount = subtotalAmount - couponResult.discountAmount + taxAmount;

  assertSafeInteger(totalAmount, "Invoice total");

  const invoice = new Invoice({
    invoiceNumber: generateInvoiceNumber(now),

    ...(checkoutData.checkoutIdempotencyKey
      ? {
          checkoutIdempotencyKey: checkoutData.checkoutIdempotencyKey,
          checkoutRequestHash: checkoutData.checkoutRequestHash,
        }
      : {}),

    user: userId,
    items: invoiceItems,
    currency,

    subtotal: createMoney(subtotalAmount, currency),
    discount: createMoney(couponResult.discountAmount, currency),
    tax: createMoney(taxAmount, currency),
    total: createMoney(totalAmount, currency),
    amountPaid: createMoney(0, currency),
    amountDue: createMoney(totalAmount, currency),

    coupon: couponResult.coupon,
    couponSnapshot: couponResult.couponSnapshot,

    status: INVOICE_STATUSES.OPEN,
    issuedAt: now,
    dueDate,
    expiresAt: effectiveExpiresAt,
    notes,
    metadata,
  });

  try {
    if (session) {
      await invoice.save({ session });

      if (hasCoupon) {
        await reserveCouponForInvoice({
          invoice,
          session,
        });
      }

      return invoice;
    }

    return await invoice.save();
  } catch (error) {
    handleInvoiceDuplicateKey(error);
  }
}

export async function getInvoiceById(invoiceId) {
  return findInvoiceById(invoiceId);
}

/**
 * Record a successful payment against an invoice.
 *
 * This operation must run inside an active MongoDB transaction.
 * The caller owns the session lifecycle.
 */
export async function recordInvoicePayment(data = {}) {
  assertObject(data);

  assertAllowedFields(data, new Set(["invoiceId", "amount", "session"]));

  const { invoiceId, amount, session } = data;

  assertObjectId(invoiceId, "Invoice ID");

  if (!session || typeof session.inTransaction !== "function") {
    throw new AppError(
      400,
      "An active MongoDB transaction session is required.",
      "TRANSACTION_SESSION_REQUIRED",
    );
  }

  if (!session.inTransaction()) {
    throw new AppError(
      409,
      "Invoice payment must be recorded inside an active transaction.",
      "TRANSACTION_NOT_ACTIVE",
    );
  }

  assertObject(amount, "Payment amount must be an object.");

  assertAllowedFields(amount, new Set(["amount", "currency"]));

  assertSafeInteger(amount.amount, "Payment amount", 1);

  if (typeof amount.currency !== "string") {
    throw new AppError(
      400,
      "Payment currency is required.",
      "INVALID_CURRENCY",
    );
  }

  assertCurrency(amount.currency);

  const invoice = await findInvoiceById(invoiceId, session);

  const payableStatuses = [
    INVOICE_STATUSES.OPEN,
    INVOICE_STATUSES.PARTIALLY_PAID,
    INVOICE_STATUSES.OVERDUE,
  ];

  if (!payableStatuses.includes(invoice.status)) {
    throw new AppError(
      409,
      "This invoice cannot receive payments in its current status.",
      "INVOICE_NOT_PAYABLE",
    );
  }

  if (amount.currency !== invoice.currency) {
    throw new AppError(
      409,
      "Payment currency does not match invoice currency.",
      "PAYMENT_CURRENCY_MISMATCH",
    );
  }

  const amountDue = invoice.amountDue.amount;
  const amountPaid = invoice.amountPaid.amount;

  if (amount.amount > amountDue) {
    throw new AppError(
      409,
      "Payment amount exceeds the outstanding invoice balance.",
      "PAYMENT_EXCEEDS_AMOUNT_DUE",
    );
  }

  const newAmountPaid = amountPaid + amount.amount;
  const newAmountDue = amountDue - amount.amount;

  assertSafeInteger(newAmountPaid, "Updated amount paid");
  assertSafeInteger(newAmountDue, "Updated amount due");

  invoice.amountPaid = createMoney(newAmountPaid, invoice.currency);
  invoice.amountDue = createMoney(newAmountDue, invoice.currency);

  if (newAmountDue === 0) {
    invoice.status = INVOICE_STATUSES.PAID;
    invoice.paidAt = new Date();
  } else {
    invoice.status = INVOICE_STATUSES.PARTIALLY_PAID;
    invoice.paidAt = null;
  }

  return invoice.save({ session });
}

export async function getInvoiceByNumber(invoiceNumber) {
  if (typeof invoiceNumber !== "string" || !invoiceNumber.trim()) {
    throw new AppError(
      400,
      "Invoice number is required.",
      "INVALID_INVOICE_NUMBER",
    );
  }

  const invoice = await Invoice.findOne({
    invoiceNumber: invoiceNumber.trim().toUpperCase(),
  });

  if (!invoice) {
    throw new AppError(404, "Invoice not found.", "INVOICE_NOT_FOUND");
  }

  return invoice;
}

export async function listInvoices(filters = {}) {
  assertObject(filters);

  const allowedFilters = new Set(["userId", "status"]);

  assertAllowedFields(filters, allowedFilters);

  const query = {};

  if (filters.userId != null) {
    assertObjectId(filters.userId, "User ID");
    query.user = filters.userId;
  }

  if (filters.status != null) {
    if (!Object.values(INVOICE_STATUSES).includes(filters.status)) {
      throw new AppError(
        400,
        "Invalid invoice status.",
        "INVALID_INVOICE_STATUS",
      );
    }

    query.status = filters.status;
  }

  return Invoice.find(query).sort({
    createdAt: -1,
  });
}

async function withMongoTransaction(operation, externalSession = null) {
  if (externalSession) {
    assertActiveTransactionSession(externalSession);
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
}

export async function voidInvoice(invoiceId, options = {}) {
  assertObject(options);

  assertAllowedFields(options, new Set(["session"]));

  const { session = null } = options;

  assertActiveTransactionSession(session);

  return withMongoTransaction(async (transactionSession) => {
    const invoice = await findInvoiceById(invoiceId, transactionSession);

    if (
      ![INVOICE_STATUSES.DRAFT, INVOICE_STATUSES.OPEN].includes(invoice.status)
    ) {
      throw new AppError(
        409,
        "Only draft or open invoices can be voided.",
        "INVOICE_CANNOT_BE_VOIDED",
      );
    }

    if (invoice.amountPaid.amount !== 0) {
      throw new AppError(
        409,
        "An invoice with payments cannot be voided.",
        "INVOICE_HAS_PAYMENTS",
      );
    }

    if (invoice.coupon) {
      await releaseCouponReservation({
        invoice,
        session: transactionSession,
        reason: "invoice_voided",
      });
    }

    invoice.status = INVOICE_STATUSES.VOID;
    invoice.voidedAt = new Date();

    return invoice.save({
      session: transactionSession,
    });
  }, session);
}

export async function expireInvoice(invoiceId, options = {}) {
  assertObject(options);

  assertAllowedFields(options, new Set(["session", "at"]));

  const { session = null, at = new Date() } = options;

  assertActiveTransactionSession(session);

  if (!(at instanceof Date) || Number.isNaN(at.getTime())) {
    throw new AppError(
      400,
      "Expiration reference time must be a valid date.",
      "INVALID_EXPIRATION_DATE",
    );
  }

  return withMongoTransaction(async (transactionSession) => {
    const invoice = await findInvoiceById(invoiceId, transactionSession);

    // Idempotency: an already expired invoice needs no further action.
    if (invoice.status === INVOICE_STATUSES.EXPIRED) {
      return invoice;
    }

    // Partially paid invoices remain collectible.
    if (invoice.amountPaid.amount > 0) {
      return invoice;
    }

    // Only unpaid invoices in these states can expire.
    if (
      ![
        INVOICE_STATUSES.DRAFT,
        INVOICE_STATUSES.OPEN,
        INVOICE_STATUSES.OVERDUE,
      ].includes(invoice.status)
    ) {
      return invoice;
    }

    // dueDate does not determine expiration.
    if (
      !(invoice.expiresAt instanceof Date) ||
      invoice.expiresAt.getTime() > at.getTime()
    ) {
      return invoice;
    }

    if (invoice.coupon) {
      await releaseCouponReservation({
        invoice,
        session: transactionSession,
        reason: "invoice_expired",
      });
    }

    invoice.status = INVOICE_STATUSES.EXPIRED;

    return invoice.save({
      session: transactionSession,
    });
  }, session);
}

export default {
  createInvoice,
  getInvoiceById,
  getInvoiceByNumber,
  listInvoices,
  recordInvoicePayment,
  voidInvoice,
  expireInvoice,
};
