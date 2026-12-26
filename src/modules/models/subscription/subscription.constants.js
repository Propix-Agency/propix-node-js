export const ENTITLEMENT_VALUE_TYPES = Object.freeze({
  BOOLEAN: "boolean",
  NUMBER: "number",
});

export const ENTITLEMENT_AGGREGATION_POLICIES = Object.freeze({
  ANY: "any",
  HIGHEST: "highest",
  SUM: "sum",
});

export const ENTITLEMENT_AGGREGATION_POLICIES_BY_TYPE = Object.freeze({
  [ENTITLEMENT_VALUE_TYPES.BOOLEAN]: Object.freeze([
    ENTITLEMENT_AGGREGATION_POLICIES.ANY,
  ]),

  [ENTITLEMENT_VALUE_TYPES.NUMBER]: Object.freeze([
    ENTITLEMENT_AGGREGATION_POLICIES.HIGHEST,
    ENTITLEMENT_AGGREGATION_POLICIES.SUM,
  ]),
});

// How a subscription was obtained.
export const SUBSCRIPTION_SOURCES = Object.freeze({
  PURCHASE: "purchase",
  ADMIN_GRANT: "admin_grant",
});

// Subscription lifecycle states.
export const SUBSCRIPTION_STATUSES = Object.freeze({
  SCHEDULED: "scheduled",
  ACTIVE: "active",
  EXPIRED: "expired",
  CANCELLED: "cancelled",
  REFUNDED: "refunded",
});
