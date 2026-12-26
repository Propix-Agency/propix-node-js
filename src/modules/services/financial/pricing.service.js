
import mongoose from "mongoose";

import Pricing from "../../models/financial/pricing.model.js";

import {
  CURRENCIES,
  PRICING_INTERVALS,
  PRICING_TARGETS,
  PRICING_TYPES,
} from "../../models/financial/financial.constants.js";

import {
  AppError,
} from "../../../middlewares/errorHandling/appError.js";

const CREATE_FIELDS = [
  "code",
  "name",
  "nameAr",
  "description",
  "target",
  "type",
  "amount",
  "rateBps",
  "currency",
  "interval",
  "durationDays",
  "freeTrialDays",
  "minimumAmount",
  "maximumAmount",
  "isActive",
  "effectiveFrom",
  "effectiveUntil",
  "metadata",
];

const UPDATE_FIELDS = CREATE_FIELDS.filter(
  (field) => field !== "code",
);

const LIST_FILTER_FIELDS = [
  "target",
  "type",
  "currency",
  "interval",
  "isActive",
];

function assertObjectData(data, message) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new AppError(400, message, "INVALID_PRICING_DATA");
  }
}

function assertAllowedFields(data, allowedFields) {
  const unknownFields = Object.keys(data).filter(
    (field) => !allowedFields.includes(field),
  );

  if (unknownFields.length > 0) {
    throw new AppError(
      400,
      "Pricing contains unsupported fields.",
      "INVALID_PRICING_FIELDS",
      { fields: unknownFields },
    );
  }
}

function normalizeCode(value) {
  if (typeof value !== "string") {
    return value;
  }

  return value.trim().toLowerCase();
}

function normalizeId(value) {
  if (value == null || value === "") {
    return null;
  }

  return String(value._id ?? value);
}

function assertValidObjectId(value) {
  const id = normalizeId(value);

  if (!id || !mongoose.isValidObjectId(id)) {
    throw new AppError(
      400,
      "A valid pricing ID is required.",
      "INVALID_PRICING_ID",
    );
  }

  return id;
}

function assertBoolean(value, field) {
  if (typeof value !== "boolean") {
    throw new AppError(
      400,
      `${field} must be a boolean.`,
      "INVALID_PRICING_FILTER",
      { field },
    );
  }
}

function handleDuplicateKeyError(error, code) {
  if (error?.code !== 11000) {
    throw error;
  }

  throw new AppError(
    409,
    "A pricing rule with this code already exists.",
    "PRICING_CODE_CONFLICT",
    { code: normalizeCode(code) },
  );
}

function assertValidTarget(target) {
  if (
    typeof target !== "string" ||
    !Object.values(PRICING_TARGETS).includes(target)
  ) {
    throw new AppError(
      400,
      "A valid pricing target is required.",
      "INVALID_PRICING_TARGET",
    );
  }
}

function assertValidDate(date, field) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    throw new AppError(
      400,
      `${field} must be a valid Date.`,
      "INVALID_PRICING_DATE",
      { field },
    );
  }
}

async function findPricingById(pricingId) {
  const id = assertValidObjectId(pricingId);

  const pricing = await Pricing.findById(id);

  if (!pricing) {
    throw new AppError(
      404,
      "Pricing rule was not found.",
      "PRICING_NOT_FOUND",
    );
  }

  return pricing;
}

/**
 * Creates a pricing rule.
 */
export async function createPricing(data = {}) {
  assertObjectData(data, "Pricing data must be an object.");
  assertAllowedFields(data, CREATE_FIELDS);

  const code = normalizeCode(data.code);

  if (typeof code !== "string" || !code) {
    throw new AppError(
      400,
      "A valid pricing code is required.",
      "INVALID_PRICING_CODE",
    );
  }

  const pricing = new Pricing({
    ...data,
    code,
  });

  try {
    return await pricing.save();
  } catch (error) {
    handleDuplicateKeyError(error, code);
  }
}

/**
 * Retrieves a pricing rule by its ID.
 */
export async function getPricingById(pricingId) {
  return findPricingById(pricingId);
}

/**
 * Retrieves a pricing rule by its unique code.
 */
export async function getPricingByCode(code) {
  const normalizedCode = normalizeCode(code);

  if (
    typeof normalizedCode !== "string" ||
    !normalizedCode
  ) {
    throw new AppError(
      400,
      "A valid pricing code is required.",
      "INVALID_PRICING_CODE",
    );
  }

  const pricing = await Pricing.findOne({
    code: normalizedCode,
  });

  if (!pricing) {
    throw new AppError(
      404,
      "Pricing rule was not found.",
      "PRICING_NOT_FOUND",
    );
  }

  return pricing;
}

/**
 * Lists pricing rules using supported filters.
 */
export async function listPricing(filters = {}) {
  assertObjectData(filters, "Pricing filters must be an object.");
  assertAllowedFields(filters, LIST_FILTER_FIELDS);

  const query = {};

  if (filters.target !== undefined) {
    assertValidTarget(filters.target);
    query.target = filters.target;
  }

  if (filters.type !== undefined) {
    if (!Object.values(PRICING_TYPES).includes(filters.type)) {
      throw new AppError(
        400,
        "Invalid pricing type.",
        "INVALID_PRICING_FILTER",
        { field: "type" },
      );
    }

    query.type = filters.type;
  }

  if (filters.currency !== undefined) {
    if (!CURRENCIES.includes(filters.currency)) {
      throw new AppError(
        400,
        "Invalid pricing currency.",
        "INVALID_PRICING_FILTER",
        { field: "currency" },
      );
    }

    query.currency = filters.currency;
  }

  if (filters.interval !== undefined) {
    if (!Object.values(PRICING_INTERVALS).includes(filters.interval)) {
      throw new AppError(
        400,
        "Invalid pricing interval.",
        "INVALID_PRICING_FILTER",
        { field: "interval" },
      );
    }

    query.interval = filters.interval;
  }

  if (filters.isActive !== undefined) {
    assertBoolean(filters.isActive, "isActive");
    query.isActive = filters.isActive;
  }

  return Pricing.find(query).sort({
    target: 1,
    code: 1,
  });
}

/**
 * Updates an existing pricing rule.
 *
 * The pricing code is immutable through this operation.
 */
export async function updatePricing(pricingId, updates = {}) {
  const id = assertValidObjectId(pricingId);

  assertObjectData(updates, "Pricing updates must be an object.");
  assertAllowedFields(updates, UPDATE_FIELDS);

  const pricing = await Pricing.findById(id);

  if (!pricing) {
    throw new AppError(
      404,
      "Pricing rule was not found.",
      "PRICING_NOT_FOUND",
    );
  }

  pricing.set(updates);

  return pricing.save();
}

/**
 * Activates or deactivates a pricing rule.
 */
export async function setPricingActiveStatus(pricingId, isActive) {
  const id = assertValidObjectId(pricingId);

  assertBoolean(isActive, "isActive");

  const pricing = await Pricing.findById(id);

  if (!pricing) {
    throw new AppError(
      404,
      "Pricing rule was not found.",
      "PRICING_NOT_FOUND",
    );
  }

  pricing.set({ isActive });

  return pricing.save();
}

/**
 * Finds the currently applicable pricing rule for a target.
 *
 * Throws when no active rule exists or when multiple rules
 * match the same target and currency at the requested date.
 */

export async function getActivePricingForTarget(
  target,
  { currency, at = new Date(), session } = {},
) {
  assertValidTarget(target);
  assertValidDate(at, "at");

  if (currency !== undefined && !CURRENCIES.includes(currency)) {
    throw new AppError(
      400,
      "Invalid pricing currency.",
      "INVALID_PRICING_CURRENCY",
    );
  }

  if (session !== undefined) {
    if (!session || typeof session.inTransaction !== "function") {
      throw new AppError(
        400,
        "A valid MongoDB transaction session is required.",
        "TRANSACTION_SESSION_REQUIRED",
      );
    }

    if (!session.inTransaction()) {
      throw new AppError(
        409,
        "Pricing lookup must run inside an active transaction.",
        "TRANSACTION_NOT_ACTIVE",
      );
    }
  }

  const query = {
    target,
    isActive: true,
    effectiveFrom: { $lte: at },
    $or: [{ effectiveUntil: null }, { effectiveUntil: { $gt: at } }],
  };

  if (currency !== undefined) {
    query.currency = currency;
  }

  let pricingQuery = Pricing.find(query);

  if (session) {
    pricingQuery = pricingQuery.session(session);
  }

  const pricingRules = await pricingQuery.sort({
    effectiveFrom: -1,
    createdAt: -1,
  });

  if (pricingRules.length === 0) {
    throw new AppError(
      404,
      "No active pricing rule was found for this target.",
      "ACTIVE_PRICING_NOT_FOUND",
      { target, currency },
    );
  }

  if (pricingRules.length > 1) {
    throw new AppError(
      409,
      "Multiple active pricing rules match this target.",
      "AMBIGUOUS_ACTIVE_PRICING",
      {
        target,
        currency,
        pricing_ids: pricingRules.map((item) => String(item._id)),
      },
    );
  }

  return pricingRules[0];
}


export default {
  createPricing,
  getPricingById,
  getPricingByCode,
  listPricing,
  updatePricing,
  setPricingActiveStatus,
  getActivePricingForTarget,
};
