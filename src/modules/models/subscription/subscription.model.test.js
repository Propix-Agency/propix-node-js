import { describe, expect, it } from "vitest";
import mongoose from "mongoose";

import Subscription from "./subscription.model.js";

import {
  ENTITLEMENT_AGGREGATION_POLICIES,
  ENTITLEMENT_AGGREGATION_POLICIES_BY_TYPE,
  ENTITLEMENT_VALUE_TYPES,
  SUBSCRIPTION_SOURCES,
  SUBSCRIPTION_STATUSES,
} from "./subscription.constants.js";

import {
  PRICING_INTERVALS,
  PRICING_TARGETS,
  PRICING_TYPES,
} from "../financial/financial.constants.js";

const { Types } = mongoose;

const objectId = () => new Types.ObjectId();

const now = new Date("2026-12-21T12:00:00.000Z");

const later = new Date("2027-12-21T12:00:00.000Z");

function localizedMap(prefix = "Subscription") {
  return new Map([
    ["en", `${prefix} English`],
    ["ar", `${prefix} Arabic`],
  ]);
}

function validPricingSnapshot(overrides = {}) {
  return {
    pricing_id: objectId(),
    code: "SUB-BASIC-YEARLY",
    name: "Basic Yearly Subscription",
    target: PRICING_TARGETS.SUBSCRIPTION_PLAN,
    type: PRICING_TYPES.FIXED,
    amount: 12000,
    currency: "USD",
    interval: PRICING_INTERVALS.YEARLY,
    duration_days: 365,
    free_trial_days: 0,
    ...overrides,
  };
}

function validPlanSnapshot(overrides = {}) {
  return {
    plan_id: objectId(),
    category_id: objectId(),
    name: localizedMap("Basic Plan"),
    slug: "basic-plan",
    description: localizedMap("Basic plan description"),
    is_admin_only: false,
    pricing: validPricingSnapshot(),
    ...overrides,
  };
}

function validEntitlementSnapshot(overrides = {}) {
  return {
    entitlement_id: objectId(),
    key: "property_limit",
    name: localizedMap("Property Limit"),
    description: localizedMap("Maximum properties"),
    value_type: ENTITLEMENT_VALUE_TYPES.NUMBER,
    aggregation_policy: ENTITLEMENT_AGGREGATION_POLICIES.HIGHEST,
    unit: "properties",
    value: 10,
    ...overrides,
  };
}

function validGrant(overrides = {}) {
  return {
    granted_by_staff_id: objectId(),
    granted_at: now,
    reason: "Lifetime subscription granted by administration.",
    ...overrides,
  };
}

function validCancellation(overrides = {}) {
  return {
    cancelled_by_staff_id: objectId(),
    cancelled_at: now,
    reason: "Subscription cancelled by administration.",
    ...overrides,
  };
}

function validRefund(overrides = {}) {
  return {
    refund_id: objectId(),
    refunded_at: now,
    reason: "Subscription refunded.",
    ...overrides,
  };
}

function validPurchase(overrides = {}) {
  return new Subscription({
    user_id: objectId(),
    plan_id: objectId(),
    invoice_id: objectId(),
    source: SUBSCRIPTION_SOURCES.PURCHASE,
    status: SUBSCRIPTION_STATUSES.SCHEDULED,
    starts_at: later,
    expires_at: new Date("2028-12-21T12:00:00.000Z"),
    activated_at: null,
    plan_snapshot: validPlanSnapshot(),
    entitlements_snapshot: [validEntitlementSnapshot()],
    ...overrides,
  });
}

function validAdminGrant(overrides = {}) {
  return new Subscription({
    user_id: objectId(),
    plan_id: objectId(),
    invoice_id: null,
    source: SUBSCRIPTION_SOURCES.ADMIN_GRANT,
    status: SUBSCRIPTION_STATUSES.SCHEDULED,
    starts_at: later,
    expires_at: null,
    activated_at: null,
    plan_snapshot: validPlanSnapshot({
      is_admin_only: true,
      pricing: null,
    }),
    entitlements_snapshot: [validEntitlementSnapshot()],
    grant: validGrant(),
    ...overrides,
  });
}

async function expectInvalid(document, path) {
  try {
    await document.validate();
    throw new Error("Expected document validation to fail.");
  } catch (error) {
    expect(error).toBeInstanceOf(mongoose.Error.ValidationError);

    if (path) {
      expect(error.errors[path]).toBeDefined();
    }
  }
}

// --------------------------------------------------
// Basic Information
// --------------------------------------------------

describe("Subscription Model - Basic Information", () => {
  it("creates a valid purchased subscription", async () => {
    await expect(validPurchase().validate()).resolves.toBeUndefined();
  });

  it("creates a valid admin-granted lifetime subscription", async () => {
    await expect(validAdminGrant().validate()).resolves.toBeUndefined();
  });

  it("requires user_id", async () => {
    await expectInvalid(
      validPurchase({
        user_id: undefined,
      }),
      "user_id",
    );
  });

  it("requires plan_id", async () => {
    await expectInvalid(
      validPurchase({
        plan_id: undefined,
      }),
      "plan_id",
    );
  });

  it("requires source", async () => {
    await expectInvalid(
      validPurchase({
        source: undefined,
      }),
      "source",
    );
  });

  it("rejects unsupported subscription sources", async () => {
    await expectInvalid(
      validPurchase({
        source: "unknown",
      }),
      "source",
    );
  });

  it("defaults status to scheduled", () => {
    const subscription = validPurchase({
      status: undefined,
    });

    expect(subscription.status).toBe(SUBSCRIPTION_STATUSES.SCHEDULED);
  });

  it("rejects unsupported statuses", async () => {
    await expectInvalid(
      validPurchase({
        status: "pending",
      }),
      "status",
    );
  });

  it("requires starts_at", async () => {
    await expectInvalid(
      validPurchase({
        starts_at: undefined,
      }),
      "starts_at",
    );
  });

  it("defaults invoice_id to null", () => {
    const subscription = validAdminGrant({
      invoice_id: undefined,
    });

    expect(subscription.invoice_id).toBeNull();
  });

  it("defaults expires_at to null", () => {
    const subscription = validAdminGrant({
      expires_at: undefined,
    });

    expect(subscription.expires_at).toBeNull();
  });

  it("defaults activated_at to null", () => {
    const subscription = validPurchase({
      activated_at: undefined,
    });

    expect(subscription.activated_at).toBeNull();
  });

  it("defaults entitlements_snapshot to an empty array", () => {
    const subscription = validPurchase({
      entitlements_snapshot: undefined,
    });

    expect(subscription.entitlements_snapshot).toEqual([]);
  });

  it("defaults grant to null", () => {
    const subscription = validPurchase({
      grant: undefined,
    });

    expect(subscription.grant).toBeNull();
  });

  it("defaults cancellation to null", () => {
    const subscription = validPurchase({
      cancellation: undefined,
    });

    expect(subscription.cancellation).toBeNull();
  });

  it("defaults refund to null", () => {
    const subscription = validPurchase({
      refund: undefined,
    });

    expect(subscription.refund).toBeNull();
  });
});

// --------------------------------------------------
// Purchase Rules
// --------------------------------------------------

describe("Subscription Model - Purchase Rules", () => {
  it("requires invoice_id for purchased subscriptions", async () => {
    await expectInvalid(
      validPurchase({
        invoice_id: null,
      }),
      "invoice_id",
    );
  });

  it("rejects admin grant data on purchased subscriptions", async () => {
    await expectInvalid(
      validPurchase({
        grant: validGrant(),
      }),
      "grant",
    );
  });

  it("requires a commercial plan snapshot for purchases", async () => {
    await expectInvalid(
      validPurchase({
        plan_snapshot: validPlanSnapshot({
          is_admin_only: true,
          pricing: null,
        }),
      }),
      "plan_snapshot.is_admin_only",
    );
  });

  it("requires pricing snapshot for purchases", async () => {
    await expectInvalid(
      validPurchase({
        plan_snapshot: validPlanSnapshot({
          pricing: null,
        }),
      }),
      "plan_snapshot.pricing",
    );
  });

  it("requires expires_at for purchased subscriptions", async () => {
    await expectInvalid(
      validPurchase({
        expires_at: null,
      }),
      "expires_at",
    );
  });

  it("accepts a purchase with a valid commercial pricing snapshot", async () => {
    await expect(
      validPurchase({
        plan_snapshot: validPlanSnapshot({
          is_admin_only: false,
          pricing: validPricingSnapshot(),
        }),
      }).validate(),
    ).resolves.toBeUndefined();
  });
});

// --------------------------------------------------
// Admin Grant Rules
// --------------------------------------------------

describe("Subscription Model - Admin Grant Rules", () => {
  it("does not allow invoice_id on admin grants", async () => {
    await expectInvalid(
      validAdminGrant({
        invoice_id: objectId(),
      }),
      "invoice_id",
    );
  });

  it("requires grant audit information", async () => {
    await expectInvalid(
      validAdminGrant({
        grant: null,
      }),
      "grant",
    );
  });

  it("requires an admin-only plan snapshot", async () => {
    await expectInvalid(
      validAdminGrant({
        plan_snapshot: validPlanSnapshot({
          is_admin_only: false,
          pricing: validPricingSnapshot(),
        }),
      }),
      "plan_snapshot.is_admin_only",
    );
  });

  it("does not allow commercial pricing on admin grants", async () => {
    await expectInvalid(
      validAdminGrant({
        plan_snapshot: validPlanSnapshot({
          is_admin_only: true,
          pricing: validPricingSnapshot(),
        }),
      }),
      "plan_snapshot.pricing",
    );
  });

  it("does not allow expires_at on lifetime grants", async () => {
    await expectInvalid(
      validAdminGrant({
        expires_at: later,
      }),
      "expires_at",
    );
  });

  it("accepts a lifetime grant without an expiration date", async () => {
    await expect(
      validAdminGrant({
        expires_at: null,
      }).validate(),
    ).resolves.toBeUndefined();
  });
});

// --------------------------------------------------
// Pricing Snapshot
// --------------------------------------------------

describe("Subscription Model - Pricing Snapshot", () => {
  it("requires pricing_id", async () => {
    await expectInvalid(
      validPurchase({
        plan_snapshot: validPlanSnapshot({
          pricing: validPricingSnapshot({
            pricing_id: undefined,
          }),
        }),
      }),
      "plan_snapshot.pricing.pricing_id",
    );
  });

  it("references Pricing", () => {
    const schema = Subscription.schema
      .path("plan_snapshot")
      .schema.path("pricing").schema;

    expect(schema.path("pricing_id").options.ref).toBe("Pricing");
  });

  it("requires pricing code", async () => {
    await expectInvalid(
      validPurchase({
        plan_snapshot: validPlanSnapshot({
          pricing: validPricingSnapshot({
            code: undefined,
          }),
        }),
      }),
      "plan_snapshot.pricing.code",
    );
  });

  it("requires pricing name", async () => {
    await expectInvalid(
      validPurchase({
        plan_snapshot: validPlanSnapshot({
          pricing: validPricingSnapshot({
            name: undefined,
          }),
        }),
      }),
      "plan_snapshot.pricing.name",
    );
  });

  it("allows only subscription plan pricing targets", async () => {
    await expectInvalid(
      validPurchase({
        plan_snapshot: validPlanSnapshot({
          pricing: validPricingSnapshot({
            target: PRICING_TARGETS.OTHER,
          }),
        }),
      }),
      "plan_snapshot.pricing.target",
    );
  });

  it("allows only fixed pricing types", async () => {
    await expectInvalid(
      validPurchase({
        plan_snapshot: validPlanSnapshot({
          pricing: validPricingSnapshot({
            type: PRICING_TYPES.PERCENTAGE,
          }),
        }),
      }),
      "plan_snapshot.pricing.type",
    );
  });

  it("requires pricing amount", async () => {
    await expectInvalid(
      validPurchase({
        plan_snapshot: validPlanSnapshot({
          pricing: validPricingSnapshot({
            amount: undefined,
          }),
        }),
      }),
      "plan_snapshot.pricing.amount",
    );
  });

  it("accepts zero pricing amount", async () => {
    await expect(
      validPurchase({
        plan_snapshot: validPlanSnapshot({
          pricing: validPricingSnapshot({
            amount: 0,
          }),
        }),
      }).validate(),
    ).resolves.toBeUndefined();
  });

  it("rejects negative pricing amounts", async () => {
    await expectInvalid(
      validPurchase({
        plan_snapshot: validPlanSnapshot({
          pricing: validPricingSnapshot({
            amount: -1,
          }),
        }),
      }),
      "plan_snapshot.pricing.amount",
    );
  });

  it("rejects decimal pricing amounts", async () => {
    await expectInvalid(
      validPurchase({
        plan_snapshot: validPlanSnapshot({
          pricing: validPricingSnapshot({
            amount: 10.5,
          }),
        }),
      }),
      "plan_snapshot.pricing.amount",
    );
  });

  it("rejects unsafe pricing amounts", async () => {
    await expectInvalid(
      validPurchase({
        plan_snapshot: validPlanSnapshot({
          pricing: validPricingSnapshot({
            amount: Number.MAX_SAFE_INTEGER + 1,
          }),
        }),
      }),
      "plan_snapshot.pricing.amount",
    );
  });

  it("requires pricing currency", async () => {
    await expectInvalid(
      validPurchase({
        plan_snapshot: validPlanSnapshot({
          pricing: validPricingSnapshot({
            currency: undefined,
          }),
        }),
      }),
      "plan_snapshot.pricing.currency",
    );
  });

  it("converts pricing currency to uppercase", async () => {
    const subscription = validPurchase({
      plan_snapshot: validPlanSnapshot({
        pricing: validPricingSnapshot({
          currency: "usd",
        }),
      }),
    });

    await subscription.validate();

    expect(subscription.plan_snapshot.pricing.currency).toBe("USD");
  });

  it("rejects unsupported pricing currencies", async () => {
    await expectInvalid(
      validPurchase({
        plan_snapshot: validPlanSnapshot({
          pricing: validPricingSnapshot({
            currency: "EUR",
          }),
        }),
      }),
      "plan_snapshot.pricing.currency",
    );
  });

  it("requires pricing interval", async () => {
    await expectInvalid(
      validPurchase({
        plan_snapshot: validPlanSnapshot({
          pricing: validPricingSnapshot({
            interval: undefined,
          }),
        }),
      }),
      "plan_snapshot.pricing.interval",
    );
  });

  it("rejects unsupported pricing intervals", async () => {
    await expectInvalid(
      validPurchase({
        plan_snapshot: validPlanSnapshot({
          pricing: validPricingSnapshot({
            interval: "weekly",
          }),
        }),
      }),
      "plan_snapshot.pricing.interval",
    );
  });

  it("defaults duration_days to null", async () => {
    const subscription = validPurchase({
      plan_snapshot: validPlanSnapshot({
        pricing: validPricingSnapshot({
          duration_days: undefined,
        }),
      }),
    });

    await subscription.validate();

    expect(subscription.plan_snapshot.pricing.duration_days).toBeNull();
  });

  it("accepts null duration_days in a pricing snapshot", async () => {
    await expect(
      validPurchase({
        plan_snapshot: validPlanSnapshot({
          pricing: validPricingSnapshot({
            duration_days: null,
          }),
        }),
      }).validate(),
    ).resolves.toBeUndefined();
  });

  it("rejects zero duration_days", async () => {
    await expectInvalid(
      validPurchase({
        plan_snapshot: validPlanSnapshot({
          pricing: validPricingSnapshot({
            duration_days: 0,
          }),
        }),
      }),
      "plan_snapshot.pricing.duration_days",
    );
  });

  it("rejects decimal duration_days", async () => {
    await expectInvalid(
      validPurchase({
        plan_snapshot: validPlanSnapshot({
          pricing: validPricingSnapshot({
            duration_days: 1.5,
          }),
        }),
      }),
      "plan_snapshot.pricing.duration_days",
    );
  });

  it("defaults free_trial_days to zero", async () => {
    const subscription = validPurchase({
      plan_snapshot: validPlanSnapshot({
        pricing: validPricingSnapshot({
          free_trial_days: undefined,
        }),
      }),
    });

    await subscription.validate();

    expect(subscription.plan_snapshot.pricing.free_trial_days).toBe(0);
  });

  it("rejects negative free_trial_days", async () => {
    await expectInvalid(
      validPurchase({
        plan_snapshot: validPlanSnapshot({
          pricing: validPricingSnapshot({
            free_trial_days: -1,
          }),
        }),
      }),
      "plan_snapshot.pricing.free_trial_days",
    );
  });

  it("rejects decimal free_trial_days", async () => {
    await expectInvalid(
      validPurchase({
        plan_snapshot: validPlanSnapshot({
          pricing: validPricingSnapshot({
            free_trial_days: 1.5,
          }),
        }),
      }),
      "plan_snapshot.pricing.free_trial_days",
    );
  });
});

// --------------------------------------------------
// Plan Snapshot
// --------------------------------------------------

describe("Subscription Model - Plan Snapshot", () => {
  it("requires plan snapshot", async () => {
    await expectInvalid(
      validPurchase({
        plan_snapshot: undefined,
      }),
      "plan_snapshot",
    );
  });

  it("requires plan_id in the snapshot", async () => {
    await expectInvalid(
      validPurchase({
        plan_snapshot: validPlanSnapshot({
          plan_id: undefined,
        }),
      }),
      "plan_snapshot.plan_id",
    );
  });

  it("references SubscriptionPlan", () => {
    const schema = Subscription.schema.path("plan_snapshot").schema;

    expect(schema.path("plan_id").options.ref).toBe("SubscriptionPlan");
  });

  it("requires category_id in the snapshot", async () => {
    await expectInvalid(
      validPurchase({
        plan_snapshot: validPlanSnapshot({
          category_id: undefined,
        }),
      }),
      "plan_snapshot.category_id",
    );
  });

  it("references SubscriptionCategory", () => {
    const schema = Subscription.schema.path("plan_snapshot").schema;

    expect(schema.path("category_id").options.ref).toBe("SubscriptionCategory");
  });

  it("requires localized plan name", async () => {
    await expectInvalid(
      validPurchase({
        plan_snapshot: validPlanSnapshot({
          name: undefined,
        }),
      }),
      "plan_snapshot.name",
    );
  });

  it("accepts a localized plan name as a Mongoose Map", async () => {
    const subscription = validPurchase();

    await subscription.validate();

    expect(subscription.plan_snapshot.name).toBeInstanceOf(Map);
  });

  it("requires plan slug", async () => {
    await expectInvalid(
      validPurchase({
        plan_snapshot: validPlanSnapshot({
          slug: undefined,
        }),
      }),
      "plan_snapshot.slug",
    );
  });

  it("converts plan slug to lowercase", async () => {
    const subscription = validPurchase({
      plan_snapshot: validPlanSnapshot({
        slug: "BASIC-PLAN",
      }),
    });

    await subscription.validate();

    expect(subscription.plan_snapshot.slug).toBe("basic-plan");
  });

  it("defaults plan description to null", () => {
    const subscription = validPurchase({
      plan_snapshot: validPlanSnapshot({
        description: undefined,
      }),
    });

    expect(subscription.plan_snapshot.description).toBeNull();
  });

  it("requires is_admin_only", async () => {
    await expectInvalid(
      validPurchase({
        plan_snapshot: validPlanSnapshot({
          is_admin_only: undefined,
        }),
      }),
      "plan_snapshot.is_admin_only",
    );
  });
});

// --------------------------------------------------
// Entitlement Snapshots
// --------------------------------------------------

describe("Subscription Model - Entitlement Snapshots", () => {
  it("accepts an empty entitlement snapshot array", async () => {
    await expect(
      validPurchase({
        entitlements_snapshot: [],
      }).validate(),
    ).resolves.toBeUndefined();
  });

  it("accepts multiple different entitlement snapshots", async () => {
    await expect(
      validPurchase({
        entitlements_snapshot: [
          validEntitlementSnapshot(),
          validEntitlementSnapshot({
            entitlement_id: objectId(),
            key: "featured_listing",
            value_type: ENTITLEMENT_VALUE_TYPES.BOOLEAN,
            aggregation_policy: ENTITLEMENT_AGGREGATION_POLICIES.ANY,
            unit: null,
            value: true,
          }),
        ],
      }).validate(),
    ).resolves.toBeUndefined();
  });

  it("requires entitlement_id", async () => {
    await expectInvalid(
      validPurchase({
        entitlements_snapshot: [
          validEntitlementSnapshot({
            entitlement_id: undefined,
          }),
        ],
      }),
      "entitlements_snapshot.0.entitlement_id",
    );
  });

  it("references Entitlement", () => {
    const schema = Subscription.schema.path("entitlements_snapshot").schema;

    expect(schema.path("entitlement_id").options.ref).toBe("Entitlement");
  });

  it("requires entitlement key", async () => {
    await expectInvalid(
      validPurchase({
        entitlements_snapshot: [
          validEntitlementSnapshot({
            key: undefined,
          }),
        ],
      }),
      "entitlements_snapshot.0.key",
    );
  });

  it("converts entitlement key to lowercase", async () => {
    const subscription = validPurchase({
      entitlements_snapshot: [
        validEntitlementSnapshot({
          key: "PROPERTY_LIMIT",
        }),
      ],
    });

    await subscription.validate();

    expect(subscription.entitlements_snapshot[0].key).toBe("property_limit");
  });

  it("requires entitlement name", async () => {
    await expectInvalid(
      validPurchase({
        entitlements_snapshot: [
          validEntitlementSnapshot({
            name: undefined,
          }),
        ],
      }),
      "entitlements_snapshot.0.name",
    );
  });

  it("defaults entitlement description to null", async () => {
    const subscription = validPurchase({
      entitlements_snapshot: [
        validEntitlementSnapshot({
          description: undefined,
        }),
      ],
    });

    await subscription.validate();

    expect(subscription.entitlements_snapshot[0].description).toBeNull();
  });

  it("requires value_type", async () => {
    await expectInvalid(
      validPurchase({
        entitlements_snapshot: [
          validEntitlementSnapshot({
            value_type: undefined,
          }),
        ],
      }),
      "entitlements_snapshot.0.value_type",
    );
  });

  it("rejects unsupported entitlement value types", async () => {
    await expectInvalid(
      validPurchase({
        entitlements_snapshot: [
          validEntitlementSnapshot({
            value_type: "string",
          }),
        ],
      }),
      "entitlements_snapshot.0.value_type",
    );
  });

  it("accepts boolean entitlement values", async () => {
    await expect(
      validPurchase({
        entitlements_snapshot: [
          validEntitlementSnapshot({
            value_type: ENTITLEMENT_VALUE_TYPES.BOOLEAN,
            aggregation_policy: ENTITLEMENT_AGGREGATION_POLICIES.ANY,
            unit: null,
            value: true,
          }),
        ],
      }).validate(),
    ).resolves.toBeUndefined();
  });

  it("accepts false boolean entitlement values", async () => {
    await expect(
      validPurchase({
        entitlements_snapshot: [
          validEntitlementSnapshot({
            value_type: ENTITLEMENT_VALUE_TYPES.BOOLEAN,
            aggregation_policy: ENTITLEMENT_AGGREGATION_POLICIES.ANY,
            unit: null,
            value: false,
          }),
        ],
      }).validate(),
    ).resolves.toBeUndefined();
  });

  it("accepts zero numeric entitlement values", async () => {
    await expect(
      validPurchase({
        entitlements_snapshot: [
          validEntitlementSnapshot({
            value: 0,
          }),
        ],
      }).validate(),
    ).resolves.toBeUndefined();
  });

  it("accepts positive integer entitlement values", async () => {
    await expect(
      validPurchase({
        entitlements_snapshot: [
          validEntitlementSnapshot({
            value: 100,
          }),
        ],
      }).validate(),
    ).resolves.toBeUndefined();
  });

  it("accepts Number.MAX_SAFE_INTEGER entitlement values", async () => {
    await expect(
      validPurchase({
        entitlements_snapshot: [
          validEntitlementSnapshot({
            value: Number.MAX_SAFE_INTEGER,
          }),
        ],
      }).validate(),
    ).resolves.toBeUndefined();
  });

  it("rejects negative entitlement values", async () => {
    await expectInvalid(
      validPurchase({
        entitlements_snapshot: [
          validEntitlementSnapshot({
            value: -1,
          }),
        ],
      }),
      "entitlements_snapshot.0.value",
    );
  });

  it("rejects decimal entitlement values", async () => {
    await expectInvalid(
      validPurchase({
        entitlements_snapshot: [
          validEntitlementSnapshot({
            value: 1.5,
          }),
        ],
      }),
      "entitlements_snapshot.0.value",
    );
  });

  it("rejects unsafe integer entitlement values", async () => {
    await expectInvalid(
      validPurchase({
        entitlements_snapshot: [
          validEntitlementSnapshot({
            value: Number.MAX_SAFE_INTEGER + 1,
          }),
        ],
      }),
      "entitlements_snapshot.0.value",
    );
  });

  it("rejects string entitlement values", async () => {
    await expectInvalid(
      validPurchase({
        entitlements_snapshot: [
          validEntitlementSnapshot({
            value: "10",
          }),
        ],
      }),
      "entitlements_snapshot.0.value",
    );
  });

  it("rejects null entitlement values", async () => {
    await expectInvalid(
      validPurchase({
        entitlements_snapshot: [
          validEntitlementSnapshot({
            value: null,
          }),
        ],
      }),
      "entitlements_snapshot.0.value",
    );
  });

  it("requires aggregation_policy", async () => {
    await expectInvalid(
      validPurchase({
        entitlements_snapshot: [
          validEntitlementSnapshot({
            aggregation_policy: undefined,
          }),
        ],
      }),
      "entitlements_snapshot.0.aggregation_policy",
    );
  });

  it("rejects unsupported aggregation policies", async () => {
    await expectInvalid(
      validPurchase({
        entitlements_snapshot: [
          validEntitlementSnapshot({
            aggregation_policy: "average",
          }),
        ],
      }),
      "entitlements_snapshot.0.aggregation_policy",
    );
  });

  it("defaults unit to null", async () => {
    const subscription = validPurchase({
      entitlements_snapshot: [
        validEntitlementSnapshot({
          unit: undefined,
        }),
      ],
    });

    await subscription.validate();

    expect(subscription.entitlements_snapshot[0].unit).toBeNull();
  });

  it("converts unit to lowercase", async () => {
    const subscription = validPurchase({
      entitlements_snapshot: [
        validEntitlementSnapshot({
          unit: "PROPERTIES",
        }),
      ],
    });

    await subscription.validate();

    expect(subscription.entitlements_snapshot[0].unit).toBe("properties");
  });

  it("rejects units longer than 40 characters", async () => {
    await expectInvalid(
      validPurchase({
        entitlements_snapshot: [
          validEntitlementSnapshot({
            unit: "a".repeat(41),
          }),
        ],
      }),
      "entitlements_snapshot.0.unit",
    );
  });

  it("rejects duplicate entitlement references", async () => {
    const entitlementId = objectId();

    await expectInvalid(
      validPurchase({
        entitlements_snapshot: [
          validEntitlementSnapshot({
            entitlement_id: entitlementId,
          }),
          validEntitlementSnapshot({
            entitlement_id: entitlementId,
          }),
        ],
      }),
      "entitlements_snapshot",
    );
  });

  it("accepts duplicate values when entitlement references differ", async () => {
    await expect(
      validPurchase({
        entitlements_snapshot: [
          validEntitlementSnapshot({
            value: 10,
          }),
          validEntitlementSnapshot({
            entitlement_id: objectId(),
            value: 10,
          }),
        ],
      }).validate(),
    ).resolves.toBeUndefined();
  });
});

// --------------------------------------------------
// Grant Audit
// --------------------------------------------------

describe("Subscription Model - Grant Audit", () => {
  it("requires granted_by_staff_id", async () => {
    await expectInvalid(
      validAdminGrant({
        grant: validGrant({
          granted_by_staff_id: undefined,
        }),
      }),
      "grant.granted_by_staff_id",
    );
  });

  it("references StaffProfile for grant attribution", () => {
    const schema = Subscription.schema.path("grant").schema;

    expect(schema.path("granted_by_staff_id").options.ref).toBe("StaffProfile");
  });

  it("requires granted_at", async () => {
    await expectInvalid(
      validAdminGrant({
        grant: validGrant({
          granted_at: undefined,
        }),
      }),
      "grant.granted_at",
    );
  });

  it("requires grant reason", async () => {
    await expectInvalid(
      validAdminGrant({
        grant: validGrant({
          reason: undefined,
        }),
      }),
      "grant.reason",
    );
  });

  it("trims grant reason", async () => {
    const subscription = validAdminGrant({
      grant: validGrant({
        reason: "  Approved by administration.  ",
      }),
    });

    await subscription.validate();

    expect(subscription.grant.reason).toBe("Approved by administration.");
  });

  it("rejects grant reasons longer than 1000 characters", async () => {
    await expectInvalid(
      validAdminGrant({
        grant: validGrant({
          reason: "a".repeat(1001),
        }),
      }),
      "grant.reason",
    );
  });
});

// --------------------------------------------------
// Cancellation Audit
// --------------------------------------------------

describe("Subscription Model - Cancellation Audit", () => {
  it("requires cancellation information for cancelled subscriptions", async () => {
    await expectInvalid(
      validPurchase({
        status: SUBSCRIPTION_STATUSES.CANCELLED,
        cancellation: null,
      }),
      "cancellation",
    );
  });

  it("accepts a cancelled subscription with audit information", async () => {
    await expect(
      validPurchase({
        status: SUBSCRIPTION_STATUSES.CANCELLED,
        cancellation: validCancellation(),
      }).validate(),
    ).resolves.toBeUndefined();
  });

  it("allows system cancellation without staff reference", async () => {
    await expect(
      validPurchase({
        status: SUBSCRIPTION_STATUSES.CANCELLED,
        cancellation: validCancellation({
          cancelled_by_staff_id: null,
        }),
      }).validate(),
    ).resolves.toBeUndefined();
  });

  it("references StaffProfile for cancellation attribution", () => {
    const schema = Subscription.schema.path("cancellation").schema;

    expect(schema.path("cancelled_by_staff_id").options.ref).toBe(
      "StaffProfile",
    );
  });

  it("requires cancellation date", async () => {
    await expectInvalid(
      validPurchase({
        status: SUBSCRIPTION_STATUSES.CANCELLED,
        cancellation: validCancellation({
          cancelled_at: undefined,
        }),
      }),
      "cancellation.cancelled_at",
    );
  });

  it("requires cancellation reason", async () => {
    await expectInvalid(
      validPurchase({
        status: SUBSCRIPTION_STATUSES.CANCELLED,
        cancellation: validCancellation({
          reason: undefined,
        }),
      }),
      "cancellation.reason",
    );
  });

  it("rejects cancellation audit on non-cancelled subscriptions", async () => {
    await expectInvalid(
      validPurchase({
        status: SUBSCRIPTION_STATUSES.SCHEDULED,
        cancellation: validCancellation(),
      }),
      "cancellation",
    );
  });

  it("trims cancellation reason", async () => {
    const subscription = validPurchase({
      status: SUBSCRIPTION_STATUSES.CANCELLED,
      cancellation: validCancellation({
        reason: "  User requested cancellation.  ",
      }),
    });

    await subscription.validate();

    expect(subscription.cancellation.reason).toBe(
      "User requested cancellation.",
    );
  });

  it("rejects cancellation reasons longer than 1000 characters", async () => {
    await expectInvalid(
      validPurchase({
        status: SUBSCRIPTION_STATUSES.CANCELLED,
        cancellation: validCancellation({
          reason: "a".repeat(1001),
        }),
      }),
      "cancellation.reason",
    );
  });
});

// --------------------------------------------------
// Refund Audit
// --------------------------------------------------

describe("Subscription Model - Refund Audit", () => {
  it("requires refund information for refunded subscriptions", async () => {
    await expectInvalid(
      validPurchase({
        status: SUBSCRIPTION_STATUSES.REFUNDED,
        refund: null,
      }),
      "refund",
    );
  });

  it("accepts a refunded subscription with audit information", async () => {
    await expect(
      validPurchase({
        status: SUBSCRIPTION_STATUSES.REFUNDED,
        refund: validRefund(),
      }).validate(),
    ).resolves.toBeUndefined();
  });

  it("requires refund_id", async () => {
    await expectInvalid(
      validPurchase({
        status: SUBSCRIPTION_STATUSES.REFUNDED,
        refund: validRefund({
          refund_id: undefined,
        }),
      }),
      "refund.refund_id",
    );
  });

  it("references Refund", () => {
    const schema = Subscription.schema.path("refund").schema;

    expect(schema.path("refund_id").options.ref).toBe("Refund");
  });

  it("requires refunded_at", async () => {
    await expectInvalid(
      validPurchase({
        status: SUBSCRIPTION_STATUSES.REFUNDED,
        refund: validRefund({
          refunded_at: undefined,
        }),
      }),
      "refund.refunded_at",
    );
  });

  it("allows refund reason to be null", async () => {
    await expect(
      validPurchase({
        status: SUBSCRIPTION_STATUSES.REFUNDED,
        refund: validRefund({
          reason: null,
        }),
      }).validate(),
    ).resolves.toBeUndefined();
  });

  it("rejects refund audit on non-refunded subscriptions", async () => {
    await expectInvalid(
      validPurchase({
        status: SUBSCRIPTION_STATUSES.SCHEDULED,
        refund: validRefund(),
      }),
      "refund",
    );
  });

  it("trims refund reason", async () => {
    const subscription = validPurchase({
      status: SUBSCRIPTION_STATUSES.REFUNDED,
      refund: validRefund({
        reason: "  Payment refunded.  ",
      }),
    });

    await subscription.validate();

    expect(subscription.refund.reason).toBe("Payment refunded.");
  });

  it("rejects refund reasons longer than 1000 characters", async () => {
    await expectInvalid(
      validPurchase({
        status: SUBSCRIPTION_STATUSES.REFUNDED,
        refund: validRefund({
          reason: "a".repeat(1001),
        }),
      }),
      "refund.reason",
    );
  });
});

// --------------------------------------------------
// Subscription Dates and Lifecycle
// --------------------------------------------------

describe("Subscription Model - Dates and Lifecycle", () => {
  it("accepts a scheduled subscription without activation date", async () => {
    await expect(
      validPurchase({
        status: SUBSCRIPTION_STATUSES.SCHEDULED,
        activated_at: null,
      }).validate(),
    ).resolves.toBeUndefined();
  });

  it("rejects activation date on scheduled subscriptions", async () => {
    await expectInvalid(
      validPurchase({
        status: SUBSCRIPTION_STATUSES.SCHEDULED,
        activated_at: now,
      }),
      "activated_at",
    );
  });

  it("requires activation date for active subscriptions", async () => {
    await expectInvalid(
      validPurchase({
        status: SUBSCRIPTION_STATUSES.ACTIVE,
        activated_at: null,
      }),
      "activated_at",
    );
  });

  it("accepts active subscriptions with activation date", async () => {
    await expect(
      validPurchase({
        status: SUBSCRIPTION_STATUSES.ACTIVE,
        starts_at: now,
        activated_at: now,
      }).validate(),
    ).resolves.toBeUndefined();
  });

  it("rejects activation before starts_at", async () => {
    await expectInvalid(
      validPurchase({
        status: SUBSCRIPTION_STATUSES.ACTIVE,
        starts_at: later,
        activated_at: now,
      }),
      "activated_at",
    );
  });

  it("requires activation and expiration dates for expired subscriptions", async () => {
    await expectInvalid(
      validPurchase({
        status: SUBSCRIPTION_STATUSES.EXPIRED,
        activated_at: null,
      }),
      "status",
    );
  });

  it("accepts expired subscriptions with activation and expiration dates", async () => {
    await expect(
      validPurchase({
        status: SUBSCRIPTION_STATUSES.EXPIRED,
        starts_at: now,
        activated_at: now,
        expires_at: later,
      }).validate(),
    ).resolves.toBeUndefined();
  });

  it("rejects expiration equal to starts_at", async () => {
    await expectInvalid(
      validPurchase({
        starts_at: now,
        expires_at: now,
      }),
      "expires_at",
    );
  });

  it("rejects expiration before starts_at", async () => {
    await expectInvalid(
      validPurchase({
        starts_at: later,
        expires_at: now,
      }),
      "expires_at",
    );
  });

  it("accepts an admin-granted lifetime subscription as active", async () => {
    await expect(
      validAdminGrant({
        status: SUBSCRIPTION_STATUSES.ACTIVE,
        starts_at: now,
        activated_at: now,
        expires_at: null,
      }).validate(),
    ).resolves.toBeUndefined();
  });

  it("accepts an admin-granted lifetime subscription as scheduled", async () => {
    await expect(
      validAdminGrant({
        status: SUBSCRIPTION_STATUSES.SCHEDULED,
        activated_at: null,
        expires_at: null,
      }).validate(),
    ).resolves.toBeUndefined();
  });

  it("does not allow lifetime subscriptions to become expired", async () => {
    await expectInvalid(
      validAdminGrant({
        status: SUBSCRIPTION_STATUSES.EXPIRED,
        activated_at: now,
        expires_at: null,
      }),
      "status",
    );
  });
});

// --------------------------------------------------
// Strict Mode
// --------------------------------------------------


describe("Subscription Model - Strict Mode", () => {
  it("rejects unknown root fields", () => {
    expect(
      () =>
        new Subscription({
          user_id: objectId(),
          plan_id: objectId(),
          unknown_field: "unexpected",
        }),
    ).toThrow();
  });

  it("rejects unknown plan snapshot fields", async () => {
    await expectInvalid(
      validPurchase({
        plan_snapshot: validPlanSnapshot({
          unknown_field: "unexpected",
        }),
      }),
    );
  });

  it("rejects unknown pricing snapshot fields", async () => {
    await expectInvalid(
      validPurchase({
        plan_snapshot: validPlanSnapshot({
          pricing: validPricingSnapshot({
            unknown_field: "unexpected",
          }),
        }),
      }),
    );
  });

  it("rejects unknown entitlement snapshot fields", async () => {
    await expectInvalid(
      validPurchase({
        entitlements_snapshot: [
          validEntitlementSnapshot({
            unknown_field: "unexpected",
          }),
        ],
      }),
    );
  });

  it("rejects unknown grant fields", async () => {
    await expectInvalid(
      validAdminGrant({
        grant: validGrant({
          unknown_field: "unexpected",
        }),
      }),
    );
  });

  it("rejects unknown cancellation fields", async () => {
    await expectInvalid(
      validPurchase({
        status: SUBSCRIPTION_STATUSES.CANCELLED,
        cancellation: validCancellation({
          unknown_field: "unexpected",
        }),
      }),
    );
  });

  it("rejects unknown refund fields", async () => {
    await expectInvalid(
      validPurchase({
        status: SUBSCRIPTION_STATUSES.REFUNDED,
        refund: validRefund({
          unknown_field: "unexpected",
        }),
      }),
    );
  });

  it("uses strict throw mode", () => {
    expect(Subscription.schema.options.strict).toBe("throw");
  });

  it("uses strict throw mode for plan snapshots", () => {
    expect(
      Subscription.schema.path("plan_snapshot").schema.options.strict,
    ).toBe("throw");
  });

  it("uses strict throw mode for pricing snapshots", () => {
    const schema = Subscription.schema
      .path("plan_snapshot")
      .schema.path("pricing").schema;

    expect(schema.options.strict).toBe("throw");
  });

  it("uses strict throw mode for entitlement snapshots", () => {
    expect(
      Subscription.schema.path("entitlements_snapshot").schema.options.strict,
    ).toBe("throw");
  });
});


// --------------------------------------------------
// References and Immutability
// --------------------------------------------------

describe("Subscription Model - References and Immutability", () => {
  it("uses ObjectId for user_id", () => {
    expect(Subscription.schema.path("user_id").instance).toBe("ObjectId");

    expect(Subscription.schema.path("user_id").options.ref).toBe("User");
  });

  it("uses ObjectId for plan_id", () => {
    expect(Subscription.schema.path("plan_id").instance).toBe("ObjectId");

    expect(Subscription.schema.path("plan_id").options.ref).toBe(
      "SubscriptionPlan",
    );
  });

  it("uses ObjectId for invoice_id", () => {
    expect(Subscription.schema.path("invoice_id").instance).toBe("ObjectId");

    expect(Subscription.schema.path("invoice_id").options.ref).toBe("Invoice");
  });

  it("marks user_id as immutable", () => {
    expect(Subscription.schema.path("user_id").options.immutable).toBe(true);
  });

  it("marks plan_id as immutable", () => {
    expect(Subscription.schema.path("plan_id").options.immutable).toBe(true);
  });

  it("marks invoice_id as immutable", () => {
    expect(Subscription.schema.path("invoice_id").options.immutable).toBe(true);
  });

  it("marks source as immutable", () => {
    expect(Subscription.schema.path("source").options.immutable).toBe(true);
  });

  it("marks starts_at as immutable", () => {
    expect(Subscription.schema.path("starts_at").options.immutable).toBe(true);
  });

  it("marks expires_at as immutable", () => {
    expect(Subscription.schema.path("expires_at").options.immutable).toBe(true);
  });

  it("marks plan_snapshot as immutable", () => {
    expect(Subscription.schema.path("plan_snapshot").options.immutable).toBe(
      true,
    );
  });

  it("marks entitlements_snapshot as immutable", () => {
    expect(
      Subscription.schema.path("entitlements_snapshot").options.immutable,
    ).toBe(true);
  });

  it("marks grant as immutable", () => {
    expect(Subscription.schema.path("grant").options.immutable).toBe(true);
  });
});

// --------------------------------------------------
// Schema Options
// --------------------------------------------------

describe("Subscription Model - Schema Options", () => {
  it("enables timestamps", () => {
    expect(Subscription.schema.options.timestamps).toBe(true);
  });

  it("disables versionKey", () => {
    expect(Subscription.schema.options.versionKey).toBe(false);
  });

  it("uses the expected model name", () => {
    expect(Subscription.modelName).toBe("Subscription");
  });

  it("registers the model with Mongoose", () => {
    expect(Subscription).toBe(mongoose.models.Subscription);
  });

  it("uses the expected subscription source values", () => {
    expect(Object.values(SUBSCRIPTION_SOURCES)).toEqual([
      "purchase",
      "admin_grant",
    ]);
  });

  it("uses the expected subscription statuses", () => {
    expect(Object.values(SUBSCRIPTION_STATUSES)).toEqual([
      "scheduled",
      "active",
      "expired",
      "cancelled",
      "refunded",
    ]);
  });
});

// --------------------------------------------------
// Indexes
// --------------------------------------------------

describe("Subscription Model - Indexes", () => {
  const indexes = Subscription.schema.indexes();

it("defines a non-unique invoice index", () => {
  const index = indexes.find(([fields]) => fields.invoice_id === 1);

  expect(index).toBeDefined();
  expect(index[1].unique).not.toBe(true);
});

  it("uses a partial filter for invoice references", () => {
    const index = indexes.find(([fields]) => fields.invoice_id === 1);

    expect(index).toBeDefined();

    expect(index[1].partialFilterExpression).toEqual({
      invoice_id: {
        $type: "objectId",
      },
    });
  });

  it("defines a user, status, and start date index", () => {
    expect(
      indexes.some(
        ([fields]) =>
          fields.user_id === 1 && fields.status === 1 && fields.starts_at === 1,
      ),
    ).toBe(true);
  });

  it("defines a user, status, and expiration index", () => {
    expect(
      indexes.some(
        ([fields]) =>
          fields.user_id === 1 &&
          fields.status === 1 &&
          fields.expires_at === 1,
      ),
    ).toBe(true);
  });

  it("defines a plan and creation date index", () => {
    expect(
      indexes.some(
        ([fields]) => fields.plan_id === 1 && fields.createdAt === -1,
      ),
    ).toBe(true);
  });

  it("defines an admin grant audit index", () => {
    expect(
      indexes.some(
        ([fields]) =>
          fields.source === 1 &&
          fields["grant.granted_by_staff_id"] === 1 &&
          fields.createdAt === -1,
      ),
    ).toBe(true);
  });

  it("prevents multiple active or scheduled admin grants per user", () => {
    const index = indexes.find(
      ([fields]) => fields.user_id === 1 && Object.keys(fields).length === 1,
    );

    expect(index).toBeDefined();
    expect(index[1].unique).toBe(true);

    expect(index[1].partialFilterExpression).toEqual({
      source: SUBSCRIPTION_SOURCES.ADMIN_GRANT,
      status: {
        $in: [SUBSCRIPTION_STATUSES.ACTIVE, SUBSCRIPTION_STATUSES.SCHEDULED],
      },
    });
  });
});
