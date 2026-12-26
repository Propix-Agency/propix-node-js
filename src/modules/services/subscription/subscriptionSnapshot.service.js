
import mongoose from "mongoose";

import Entitlement from "../../models/subscription/entitlement.model.js";

import {
  ENTITLEMENT_VALUE_TYPES,
  ENTITLEMENT_AGGREGATION_POLICIES_BY_TYPE,
} from "../../models/subscription/subscription.constants.js";

import { AppError } from "../../../middlewares/errorHandling/appError.js";

const { isValidObjectId } = mongoose;

export function cloneLocalizedValue(value) {
  if (value == null) {
    return null;
  }

  if (value instanceof Map || typeof value?.entries === "function") {
    return Object.fromEntries(value.entries());
  }

  if (typeof value === "object" && !Array.isArray(value)) {
    return { ...value };
  }

  return value;
}

export async function buildSubscriptionEntitlementsSnapshot(plan, session) {
  const planEntitlements = plan.entitlements ?? [];

  if (!Array.isArray(planEntitlements)) {
    throw new AppError(
      409,
      "Subscription plan entitlements are invalid.",
      "SUBSCRIPTION_PLAN_ENTITLEMENTS_INVALID",
    );
  }

  if (planEntitlements.length === 0) {
    return [];
  }

  const entitlementIds = planEntitlements.map((item) => {
    if (!item || !isValidObjectId(item.entitlement_id)) {
      throw new AppError(
        409,
        "Subscription plan contains an invalid entitlement reference.",
        "SUBSCRIPTION_PLAN_ENTITLEMENT_REFERENCE_INVALID",
      );
    }

    return item.entitlement_id;
  });

  const uniqueIds = new Set(entitlementIds.map((id) => id.toString()));

  if (uniqueIds.size !== entitlementIds.length) {
    throw new AppError(
      409,
      "Subscription plan contains duplicate entitlements.",
      "SUBSCRIPTION_PLAN_DUPLICATE_ENTITLEMENTS",
    );
  }

  let entitlementQuery = Entitlement.find({
    _id: { $in: entitlementIds },
  });

  if (session) {
    entitlementQuery = entitlementQuery.session(session);
  }

  const entitlements = await entitlementQuery;

  const entitlementMap = new Map(
    entitlements.map((entitlement) => [
      entitlement._id.toString(),
      entitlement,
    ]),
  );

  return planEntitlements.map((planEntitlement) => {
    const entitlement = entitlementMap.get(
      planEntitlement.entitlement_id.toString(),
    );

    if (!entitlement) {
      throw new AppError(
        409,
        "A subscription plan entitlement was not found.",
        "SUBSCRIPTION_PLAN_ENTITLEMENT_NOT_FOUND",
      );
    }

    if (entitlement.is_active !== true) {
      throw new AppError(
        409,
        "A subscription plan entitlement is inactive.",
        "SUBSCRIPTION_PLAN_ENTITLEMENT_INACTIVE",
      );
    }

    const value = planEntitlement.value;

    const isValidBoolean =
      entitlement.value_type === ENTITLEMENT_VALUE_TYPES.BOOLEAN &&
      typeof value === "boolean";

    const isValidNumber =
      entitlement.value_type === ENTITLEMENT_VALUE_TYPES.NUMBER &&
      typeof value === "number" &&
      Number.isSafeInteger(value) &&
      value >= 0;

    if (!isValidBoolean && !isValidNumber) {
      throw new AppError(
        409,
        "Subscription plan entitlement value does not match its value type.",
        "SUBSCRIPTION_PLAN_ENTITLEMENT_VALUE_INVALID",
      );
    }

    const allowedPolicies =
      ENTITLEMENT_AGGREGATION_POLICIES_BY_TYPE[entitlement.value_type];

    if (
      !Array.isArray(allowedPolicies) ||
      !allowedPolicies.includes(entitlement.aggregation_policy)
    ) {
      throw new AppError(
        409,
        "Subscription plan entitlement aggregation policy is invalid.",
        "SUBSCRIPTION_PLAN_ENTITLEMENT_POLICY_INVALID",
      );
    }

    return {
      entitlement_id: entitlement._id,
      key: entitlement.key,
      name: cloneLocalizedValue(entitlement.name),
      description: cloneLocalizedValue(entitlement.description),
      value_type: entitlement.value_type,
      aggregation_policy: entitlement.aggregation_policy,
      unit: entitlement.unit ?? null,
      value,
    };
  });
}
