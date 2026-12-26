import mongoose from "mongoose";

import Entitlement from "../../models/subscription/entitlement.model.js";
import SubscriptionCategory from "../../models/subscription/subscriptionCategory.model.js";
import SubscriptionPlan from "../../models/subscription/subscriptionPlan.model.js";

import Pricing from "../../models/financial/pricing.model.js";

import { ENTITLEMENT_VALUE_TYPES } from "../../models/subscription/subscription.constants.js";

import {
  PRICING_TARGETS,
  PRICING_TYPES,
} from "../../models/financial/financial.constants.js";

import {
  AppError,
  NotFound,
} from "../../../middlewares/errorHandling/appError.js";

const CREATE_FIELDS = [
  "category_id",
  "pricing_id",
  "is_admin_only",
  "name",
  "slug",
  "description",
  "entitlements",
  "is_active",
  "sort_order",
];

const UPDATE_FIELDS = CREATE_FIELDS.filter(
  (field) => !["category_id", "is_admin_only"].includes(field),
);

const LIST_FILTER_FIELDS = ["category_id", "is_active"];

function normalizeId(value) {
  if (value == null || value === "") {
    return null;
  }

  return String(value._id ?? value);
}

function normalizeSlug(value) {
  if (typeof value !== "string") {
    return value;
  }

  return value.trim().toLowerCase();
}

function normalizeLocalizedValue(value) {
  if (value instanceof Map) {
    return Object.fromEntries(value);
  }

  if (value?.toObject) {
    return value.toObject();
  }

  return value;
}

function assertValidObjectId(value, field) {
  const id = normalizeId(value);

  if (!id || !mongoose.isValidObjectId(id)) {
    throw new AppError(
      400,
      `A valid ${field} reference is required.`,
      "INVALID_REFERENCE",
      { field },
    );
  }

  return id;
}

function assertObjectData(data, message, errorCode) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new AppError(400, message, errorCode);
  }
}

function assertAllowedFields(data, allowedFields) {
  const unknownFields = Object.keys(data).filter(
    (field) => !allowedFields.includes(field),
  );

  if (unknownFields.length > 0) {
    throw new AppError(
      400,
      "The subscription plan contains unsupported fields.",
      "INVALID_SUBSCRIPTION_PLAN_FIELDS",
      { fields: unknownFields },
    );
  }
}

async function findCategory(categoryId, { requireActive = true } = {}) {
  const id = assertValidObjectId(categoryId, "category_id");

  const category = await SubscriptionCategory.findById(id);

  if (!category) {
    throw NotFound("Subscription category was not found.");
  }

  if (requireActive && !category.is_active) {
    throw new AppError(
      400,
      "The selected subscription category is inactive.",
      "INACTIVE_SUBSCRIPTION_CATEGORY",
      { category_id: id },
    );
  }

  return category;
}

async function findPricing(pricingId, { requireActive = true } = {}) {
  const id = assertValidObjectId(pricingId, "pricing_id");

  const pricing = await Pricing.findById(id);

  if (!pricing) {
    throw NotFound("Subscription plan pricing was not found.");
  }

  if (pricing.target !== PRICING_TARGETS.SUBSCRIPTION_PLAN) {
    throw new AppError(
      400,
      "The selected pricing does not belong to subscription plans.",
      "INVALID_SUBSCRIPTION_PLAN_PRICING_TARGET",
      { pricing_id: id },
    );
  }

  if (pricing.type !== PRICING_TYPES.FIXED) {
    throw new AppError(
      400,
      "Subscription plan pricing must use fixed pricing.",
      "INVALID_SUBSCRIPTION_PLAN_PRICING_TYPE",
      { pricing_id: id },
    );
  }

  if (requireActive && !pricing.isActive) {
    throw new AppError(
      400,
      "The selected subscription plan pricing is inactive.",
      "INACTIVE_SUBSCRIPTION_PLAN_PRICING",
      { pricing_id: id },
    );
  }

  return pricing;
}

function validateEntitlementValue(value, valueType, entitlementId) {
  const valid =
    valueType === ENTITLEMENT_VALUE_TYPES.BOOLEAN
      ? typeof value === "boolean"
      : valueType === ENTITLEMENT_VALUE_TYPES.NUMBER &&
        typeof value === "number" &&
        Number.isSafeInteger(value) &&
        value >= 0;

  if (!valid) {
    throw new AppError(
      400,
      "The entitlement value does not match its configured value type.",
      "INVALID_ENTITLEMENT_VALUE",
      {
        entitlement_id: entitlementId,
        expected_type: valueType,
      },
    );
  }
}

async function validateEntitlements(
  entitlements,
  { requireActive = true } = {},
) {
  if (!Array.isArray(entitlements)) {
    throw new AppError(
      400,
      "Subscription plan entitlements must be an array.",
      "INVALID_SUBSCRIPTION_PLAN_ENTITLEMENTS",
    );
  }

  const seenIds = new Set();
  const normalizedEntitlements = [];

  for (const item of entitlements) {
    assertObjectData(
      item,
      "Each subscription plan entitlement must be an object.",
      "INVALID_SUBSCRIPTION_PLAN_ENTITLEMENT",
    );

    const unsupportedFields = Object.keys(item).filter(
      (field) => !["entitlement_id", "value"].includes(field),
    );

    if (unsupportedFields.length > 0) {
      throw new AppError(
        400,
        "A subscription plan entitlement contains unsupported fields.",
        "INVALID_SUBSCRIPTION_PLAN_ENTITLEMENT_FIELDS",
        { fields: unsupportedFields },
      );
    }

    const entitlementId = assertValidObjectId(
      item.entitlement_id,
      "entitlement_id",
    );

    if (seenIds.has(entitlementId)) {
      throw new AppError(
        400,
        "A subscription plan cannot contain duplicate entitlements.",
        "DUPLICATE_SUBSCRIPTION_PLAN_ENTITLEMENT",
        { entitlement_id: entitlementId },
      );
    }

    seenIds.add(entitlementId);

    const entitlement = await Entitlement.findById(entitlementId);

    if (!entitlement) {
      throw NotFound("A referenced entitlement was not found.");
    }

    if (requireActive && !entitlement.is_active) {
      throw new AppError(
        400,
        "An inactive entitlement cannot be assigned to an active subscription plan.",
        "INACTIVE_SUBSCRIPTION_PLAN_ENTITLEMENT",
        { entitlement_id: entitlementId },
      );
    }

    validateEntitlementValue(item.value, entitlement.value_type, entitlementId);

    normalizedEntitlements.push({
      entitlement_id: entitlement._id,
      value: item.value,
    });
  }

  return normalizedEntitlements;
}

async function validatePlanReferences(data, { requireActive = true } = {}) {
  const isAdminOnly = data.is_admin_only ?? false;

  if (typeof isAdminOnly !== "boolean") {
    throw new AppError(
      400,
      "is_admin_only must be a boolean.",
      "INVALID_SUBSCRIPTION_PLAN_TYPE",
    );
  }

  const category = await findCategory(data.category_id, {
    requireActive,
  });

  let pricingId = null;

  if (isAdminOnly) {
    if (data.pricing_id != null) {
      throw new AppError(
        400,
        "Admin-only subscription plans cannot have pricing.",
        "ADMIN_ONLY_PLAN_CANNOT_HAVE_PRICING",
      );
    }
  } else {
    const pricing = await findPricing(data.pricing_id, {
      requireActive,
    });

    pricingId = pricing._id;
  }

  const entitlements = await validateEntitlements(data.entitlements ?? [], {
    requireActive,
  });

  return {
    category_id: category._id,
    pricing_id: pricingId,
    entitlements,
  };
}

async function assertUniqueSlug(slug, excludedId = null) {
  const normalizedSlug = normalizeSlug(slug);

  if (typeof normalizedSlug !== "string" || !normalizedSlug) {
    return;
  }

  const filter = {
    slug: normalizedSlug,
  };

  if (excludedId) {
    filter._id = {
      $ne: excludedId,
    };
  }

  const existingPlan = await SubscriptionPlan.findOne(filter).select("_id");

  if (existingPlan) {
    throw new AppError(
      409,
      "A subscription plan with this slug already exists.",
      "DUPLICATE_SUBSCRIPTION_PLAN_SLUG",
      { slug: normalizedSlug },
    );
  }
}

function handleDuplicateKeyError(error, slug) {
  if (error?.code !== 11000) {
    throw error;
  }

  throw new AppError(
    409,
    "A subscription plan with this slug already exists.",
    "DUPLICATE_SUBSCRIPTION_PLAN_SLUG",
    { slug: normalizeSlug(slug) },
  );
}

function buildMergedPlanData(plan, updates = {}) {
  const mergedData = {
    category_id: plan.category_id,
    pricing_id: plan.pricing_id,
    is_admin_only: plan.is_admin_only ?? false,

    name: normalizeLocalizedValue(plan.name),
    slug: plan.slug,
    description: normalizeLocalizedValue(plan.description),

    entitlements: plan.entitlements.map((item) => ({
      entitlement_id: item.entitlement_id,
      value: item.value,
    })),

    is_active: plan.is_active,
    sort_order: plan.sort_order,
  };

  Object.assign(mergedData, updates);

  return mergedData;
}

// CREATE SUBSCRIPTION PLAN

export async function createSubscriptionPlan(data = {}) {
  assertObjectData(
    data,
    "Subscription plan data must be an object.",
    "INVALID_SUBSCRIPTION_PLAN_DATA",
  );

  assertAllowedFields(data, CREATE_FIELDS);

  const validatedData = await validatePlanReferences(data, {
    requireActive: data.is_active !== false,
  });

  await assertUniqueSlug(data.slug);

  const plan = new SubscriptionPlan({
    ...data,
    ...validatedData,
    slug: normalizeSlug(data.slug),
  });

  try {
    return await plan.save();
  } catch (error) {
    handleDuplicateKeyError(error, data.slug);
  }
}

// UPDATE SUBSCRIPTION PLAN

export async function updateSubscriptionPlan(planId, updates = {}) {
  const id = assertValidObjectId(planId, "subscription_plan");

  assertObjectData(
    updates,
    "Subscription plan updates must be an object.",
    "INVALID_SUBSCRIPTION_PLAN_UPDATES",
  );

  assertAllowedFields(updates, UPDATE_FIELDS);

  const plan = await SubscriptionPlan.findById(id);

  if (!plan) {
    throw NotFound("Subscription plan was not found.");
  }

  const mergedData = buildMergedPlanData(plan, updates);

  const validatedData = await validatePlanReferences(mergedData, {
    requireActive: mergedData.is_active !== false,
  });

  await assertUniqueSlug(mergedData.slug, plan._id);

  plan.set({
    ...updates,
    ...validatedData,
    slug: normalizeSlug(mergedData.slug),
  });

  try {
    return await plan.save();
  } catch (error) {
    handleDuplicateKeyError(error, mergedData.slug);
  }
}

// CHANGE SUBSCRIPTION PLAN ACTIVE STATUS

export async function setSubscriptionPlanActiveStatus(planId, isActive) {
  const id = assertValidObjectId(planId, "subscription_plan");

  if (typeof isActive !== "boolean") {
    throw new AppError(
      400,
      "isActive must be a boolean.",
      "INVALID_SUBSCRIPTION_PLAN_STATUS",
    );
  }

  const plan = await SubscriptionPlan.findById(id);

  if (!plan) {
    throw NotFound("Subscription plan was not found.");
  }

  if (plan.is_active === isActive) {
    return plan;
  }

  if (isActive) {
    const mergedData = buildMergedPlanData(plan);

    const validatedData = await validatePlanReferences(mergedData, {
      requireActive: true,
    });

    plan.set(validatedData);
  }

  plan.set({
    is_active: isActive,
  });

  return plan.save();
}

// GET SUBSCRIPTION PLAN BY ID

export async function getSubscriptionPlanById(planId) {
  const id = assertValidObjectId(planId, "subscription_plan");

  const plan = await SubscriptionPlan.findById(id);

  if (!plan) {
    throw NotFound("Subscription plan was not found.");
  }

  return plan;
}

// GET SUBSCRIPTION PLANS BY CATEGORY

export async function getSubscriptionPlansByCategory(categoryId) {
  const category = await findCategory(categoryId, { requireActive: false });

  return SubscriptionPlan.find({
    category_id: category._id,
  }).sort({
    sort_order: 1,
    createdAt: -1,
  });
}

// LIST SUBSCRIPTION PLANS

export async function listSubscriptionPlans(filters = {}) {
  assertObjectData(
    filters,
    "Subscription plan filters must be an object.",
    "INVALID_SUBSCRIPTION_PLAN_FILTERS",
  );

  assertAllowedFields(filters, LIST_FILTER_FIELDS);

  const query = {};

  if (filters.category_id !== undefined) {
    query.category_id = assertValidObjectId(filters.category_id, "category_id");
  }

  if (filters.is_active !== undefined) {
    if (typeof filters.is_active !== "boolean") {
      throw new AppError(
        400,
        "is_active filter must be a boolean.",
        "INVALID_SUBSCRIPTION_PLAN_FILTER",
        { field: "is_active" },
      );
    }

    query.is_active = filters.is_active;
  }

  return SubscriptionPlan.find(query).sort({
    sort_order: 1,
    createdAt: -1,
  });
}

export default {
  createSubscriptionPlan,
  updateSubscriptionPlan,
  setSubscriptionPlanActiveStatus,
  getSubscriptionPlanById,
  getSubscriptionPlansByCategory,
  listSubscriptionPlans,
};
