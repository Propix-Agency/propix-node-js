import mongoose from "mongoose";

import {
  ENTITLEMENT_AGGREGATION_POLICIES,
  ENTITLEMENT_AGGREGATION_POLICIES_BY_TYPE,
  ENTITLEMENT_VALUE_TYPES,
  SUBSCRIPTION_SOURCES,
  SUBSCRIPTION_STATUSES,
} from "./subscription.constants.js";

import {
  CURRENCIES,
  PRICING_INTERVALS,
  PRICING_TARGETS,
  PRICING_TYPES,
} from "../financial/financial.constants.js";

const { Schema, model, models } = mongoose;

// --------------------------------------------------
// Localized snapshot fields
// --------------------------------------------------

const localizedSnapshotMap = {
  type: Map,
  of: {
    type: String,
    trim: true,
  },
  default: undefined,
};

// --------------------------------------------------
// Pricing snapshot
// --------------------------------------------------

const subscriptionPricingSnapshotSchema = new Schema(
  {
    pricing_id: {
      type: Schema.Types.ObjectId,
      ref: "Pricing",
      required: true,
      immutable: true,
    },

    code: {
      type: String,
      required: true,
      trim: true,
      immutable: true,
    },

    name: {
      type: String,
      required: true,
      trim: true,
      immutable: true,
    },

    target: {
      type: String,
      required: true,
      enum: [PRICING_TARGETS.SUBSCRIPTION_PLAN],
      immutable: true,
    },

    type: {
      type: String,
      required: true,
      enum: [PRICING_TYPES.FIXED],
      immutable: true,
    },

    amount: {
      type: Number,
      required: true,
      min: 0,
      immutable: true,
      validate: {
        validator: Number.isSafeInteger,
        message: "Pricing amount must be a safe integer.",
      },
    },

    currency: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      enum: CURRENCIES,
      immutable: true,
    },

    interval: {
      type: String,
      required: true,
      enum: Object.values(PRICING_INTERVALS),
      immutable: true,
    },

    duration_days: {
      type: Number,
      default: null,
      min: 1,
      immutable: true,
      validate: {
        validator(value) {
          return value == null || Number.isSafeInteger(value);
        },
        message: "Duration must be a positive safe integer.",
      },
    },

    free_trial_days: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      immutable: true,
      validate: {
        validator: Number.isSafeInteger,
        message: "Free trial days must be a safe integer.",
      },
    },
  },
  {
    _id: false,
    strict: "throw",
  },
);

// --------------------------------------------------
// Plan snapshot
// --------------------------------------------------

const subscriptionPlanSnapshotSchema = new Schema(
  {
    plan_id: {
      type: Schema.Types.ObjectId,
      ref: "SubscriptionPlan",
      required: true,
      immutable: true,
    },

    category_id: {
      type: Schema.Types.ObjectId,
      ref: "SubscriptionCategory",
      required: true,
      immutable: true,
    },

    name: {
      ...localizedSnapshotMap,
      required: true,
      immutable: true,
    },

    slug: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      immutable: true,
      maxlength: 100,
    },

    description: {
      ...localizedSnapshotMap,
      default: null,
      immutable: true,
    },

    is_admin_only: {
      type: Boolean,
      required: true,
      immutable: true,
    },

    pricing: {
      type: subscriptionPricingSnapshotSchema,
      default: null,
      immutable: true,
    },
  },
  {
    _id: false,
    strict: "throw",
  },
);

// --------------------------------------------------
// Entitlement snapshot
// --------------------------------------------------

const subscriptionEntitlementSnapshotSchema = new Schema(
  {
    entitlement_id: {
      type: Schema.Types.ObjectId,
      ref: "Entitlement",
      required: true,
      immutable: true,
    },

    key: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      immutable: true,
      maxlength: 100,
    },

    name: {
      ...localizedSnapshotMap,
      required: true,
      immutable: true,
    },

    description: {
      ...localizedSnapshotMap,
      default: null,
      immutable: true,
    },

    value_type: {
      type: String,
      required: true,
      enum: Object.values(ENTITLEMENT_VALUE_TYPES),
      immutable: true,
    },

    aggregation_policy: {
      type: String,
      required: true,
      enum: Object.values(ENTITLEMENT_AGGREGATION_POLICIES),
      immutable: true,
      validate: {
        validator(value) {
          const allowedPolicies =
            ENTITLEMENT_AGGREGATION_POLICIES_BY_TYPE[this.value_type];

          return (
            Array.isArray(allowedPolicies) && allowedPolicies.includes(value)
          );
        },
        message:
          "Aggregation policy is incompatible with entitlement value type.",
      },
    },

    unit: {
      type: String,
      default: null,
      trim: true,
      lowercase: true,
      maxlength: 40,
      immutable: true,
      validate: {
        validator(value) {
          if (this.value_type === ENTITLEMENT_VALUE_TYPES.BOOLEAN) {
            return value == null;
          }

          return true;
        },
        message: "Boolean entitlements cannot have a unit.",
      },
    },

    value: {
      type: Schema.Types.Mixed,
      required: true,
      immutable: true,
      validate: {
        validator(value) {
          if (this.value_type === ENTITLEMENT_VALUE_TYPES.BOOLEAN) {
            return typeof value === "boolean";
          }

          if (this.value_type === ENTITLEMENT_VALUE_TYPES.NUMBER) {
            return (
              typeof value === "number" &&
              Number.isSafeInteger(value) &&
              value >= 0
            );
          }

          return false;
        },
        message: "Entitlement value must match its declared value type.",
      },
    },
  },
  {
    _id: false,
    strict: "throw",
  },
);

// --------------------------------------------------
// Admin grant audit
// --------------------------------------------------

const subscriptionGrantSchema = new Schema(
  {
    granted_by_staff_id: {
      type: Schema.Types.ObjectId,
      ref: "StaffProfile",
      required: true,
      immutable: true,
    },

    granted_at: {
      type: Date,
      required: true,
      immutable: true,
    },

    reason: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1000,
      immutable: true,
    },
  },
  {
    _id: false,
    strict: "throw",
  },
);

// --------------------------------------------------
// Cancellation audit
// --------------------------------------------------

const subscriptionCancellationSchema = new Schema(
  {
    cancelled_by_staff_id: {
      type: Schema.Types.ObjectId,
      ref: "StaffProfile",
      default: null,
      immutable: true,
    },

    cancelled_at: {
      type: Date,
      required: true,
      immutable: true,
    },

    reason: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1000,
      immutable: true,
    },
  },
  {
    _id: false,
    strict: "throw",
  },
);

// --------------------------------------------------
// Refund audit
// --------------------------------------------------

const subscriptionRefundSchema = new Schema(
  {
    refund_id: {
      type: Schema.Types.ObjectId,
      ref: "Refund",
      required: true,
    },

    refunded_at: {
      type: Date,
      required: true,
    },

    reason: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: null,
    },
  },
  {
    _id: false,
    strict: "throw",
  },
);

// --------------------------------------------------
// Main subscription schema
// --------------------------------------------------

const subscriptionSchema = new Schema(
  {
    user_id: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },

    plan_id: {
      type: Schema.Types.ObjectId,
      ref: "SubscriptionPlan",
      required: true,
      immutable: true,
    },

    invoice_id: {
      type: Schema.Types.ObjectId,
      ref: "Invoice",
      default: null,
      immutable: true,
    },

    source: {
      type: String,
      required: true,
      enum: Object.values(SUBSCRIPTION_SOURCES),
      immutable: true,
    },

    status: {
      type: String,
      required: true,
      enum: Object.values(SUBSCRIPTION_STATUSES),
      default: SUBSCRIPTION_STATUSES.SCHEDULED,
    },

    starts_at: {
      type: Date,
      required: true,
      immutable: true,
    },

    expires_at: {
      type: Date,
      default: null,
      immutable: true,
    },

    activated_at: {
      type: Date,
      default: null,
    },

    plan_snapshot: {
      type: subscriptionPlanSnapshotSchema,
      required: true,
      immutable: true,
    },

    entitlements_snapshot: {
      type: [subscriptionEntitlementSnapshotSchema],
      default: [],
      immutable: true,
      validate: {
        validator(entitlements) {
          if (!Array.isArray(entitlements)) {
            return false;
          }

          const ids = [];

          for (const item of entitlements) {
            if (!item || !item.entitlement_id) {
              return false;
            }

            ids.push(item.entitlement_id.toString());
          }

          return new Set(ids).size === ids.length;
        },
        message:
          "Subscription entitlement snapshots must have unique entitlement references.",
      },
    },

    grant: {
      type: subscriptionGrantSchema,
      default: null,
      immutable: true,
    },

    cancellation: {
      type: subscriptionCancellationSchema,
      default: null,
    },

    refund: {
      type: subscriptionRefundSchema,
      default: null,
    },
  },
  {
    timestamps: true,
    strict: "throw",
    versionKey: false,
  },
);

subscriptionSchema.pre("save", async function () {
  if (this.isNew || !this.isModified("refund")) {
    return;
  }

  const query = this.constructor.findById(this._id).select("refund");

  const session = this.$session();

  if (session) {
    query.session(session);
  }

  const existingSubscription = await query.lean();

  if (!existingSubscription || existingSubscription.refund == null) {
    return;
  }

  throw new Error(
    "Subscription refund audit cannot be modified once recorded.",
  );
});

// --------------------------------------------------
// Cross-field validation
// --------------------------------------------------

subscriptionSchema.pre("validate", function () {
  const isPurchase = this.source === SUBSCRIPTION_SOURCES.PURCHASE;

  const isAdminGrant = this.source === SUBSCRIPTION_SOURCES.ADMIN_GRANT;

  const planSnapshot = this.plan_snapshot;

  // Purchase must have an invoice.
  if (isPurchase && !this.invoice_id) {
    this.invalidate(
      "invoice_id",
      "A purchased subscription must reference an invoice.",
    );
  }

  // Admin grant must not have an invoice.
  if (isAdminGrant && this.invoice_id != null) {
    this.invalidate(
      "invoice_id",
      "An admin-granted subscription cannot reference a purchase invoice.",
    );
  }

  // Purchase must not contain admin grant audit data.
  if (isPurchase && this.grant != null) {
    this.invalidate(
      "grant",
      "Purchased subscriptions cannot contain admin grant data.",
    );
  }

  // Admin grant must contain grant audit data.
  if (isAdminGrant && !this.grant) {
    this.invalidate(
      "grant",
      "Admin-granted subscriptions require grant audit information.",
    );
  }

  // Plan type must match the subscription source.
  if (planSnapshot) {
    if (isPurchase && planSnapshot.is_admin_only !== false) {
      this.invalidate(
        "plan_snapshot.is_admin_only",
        "Purchased subscriptions must use commercial plans.",
      );
    }

    if (isAdminGrant && planSnapshot.is_admin_only !== true) {
      this.invalidate(
        "plan_snapshot.is_admin_only",
        "Admin grants must use admin-only plans.",
      );
    }

    // Commercial purchase requires pricing snapshot.
    if (isPurchase && !planSnapshot.pricing) {
      this.invalidate(
        "plan_snapshot.pricing",
        "Purchased subscriptions require a pricing snapshot.",
      );
    }

    // Admin-only lifetime grant must not contain pricing.
    if (isAdminGrant && planSnapshot.pricing != null) {
      this.invalidate(
        "plan_snapshot.pricing",
        "Admin-only lifetime plans cannot contain commercial pricing.",
      );
    }
  }

  // Lifetime is exclusive to admin grants.
  if (isPurchase && this.expires_at == null) {
    this.invalidate(
      "expires_at",
      "Purchased subscriptions must have an expiration date.",
    );
  }

  if (isAdminGrant && this.expires_at != null) {
    this.invalidate(
      "expires_at",
      "Admin-granted lifetime subscriptions must not have an expiration date.",
    );
  }

  // Validate subscription dates.
  if (this.expires_at && this.starts_at && this.expires_at <= this.starts_at) {
    this.invalidate(
      "expires_at",
      "Expiration date must be after the start date.",
    );
  }

  // Scheduled subscriptions have not been activated.
  if (
    this.status === SUBSCRIPTION_STATUSES.SCHEDULED &&
    this.activated_at != null
  ) {
    this.invalidate(
      "activated_at",
      "Scheduled subscriptions cannot have an activation date.",
    );
  }

  // Active subscriptions require activation information.
  if (this.status === SUBSCRIPTION_STATUSES.ACTIVE && !this.activated_at) {
    this.invalidate(
      "activated_at",
      "Active subscriptions require an activation date.",
    );
  }

  if (
    this.status === SUBSCRIPTION_STATUSES.ACTIVE &&
    this.activated_at &&
    this.starts_at &&
    this.activated_at < this.starts_at
  ) {
    this.invalidate(
      "activated_at",
      "Activation date cannot be before the subscription start date.",
    );
  }

  // Expired subscriptions must have a finite expiration date.
  if (
    this.status === SUBSCRIPTION_STATUSES.EXPIRED &&
    (!this.expires_at || !this.activated_at)
  ) {
    this.invalidate(
      "status",
      "Expired subscriptions require activation and expiration dates.",
    );
  }

  // Cancelled subscriptions require cancellation audit information.
  if (this.status === SUBSCRIPTION_STATUSES.CANCELLED && !this.cancellation) {
    this.invalidate(
      "cancellation",
      "Cancelled subscriptions require cancellation audit information.",
    );
  }

  // Refunded subscriptions require refund audit information.
  if (this.status === SUBSCRIPTION_STATUSES.REFUNDED && !this.refund) {
    this.invalidate(
      "refund",
      "Refunded subscriptions require refund audit information.",
    );
  }

  // Terminal states cannot retain incompatible audit records.
if (
  this.status !== SUBSCRIPTION_STATUSES.CANCELLED &&
  this.status !== SUBSCRIPTION_STATUSES.REFUNDED &&
  this.cancellation
) {
  this.invalidate(
    "cancellation",
    "Cancellation information is only allowed for cancelled or refunded subscriptions.",
  );
}

  if (this.status !== SUBSCRIPTION_STATUSES.REFUNDED && this.refund) {
    this.invalidate(
      "refund",
      "Refund information is only allowed for refunded subscriptions.",
    );
  }
});

// --------------------------------------------------
// Indexes
// --------------------------------------------------

// Multiple subscriptions may belong to the same invoice.
// Admin grants have no invoice and are excluded.
subscriptionSchema.index(
  { invoice_id: 1 },
  {
    partialFilterExpression: {
      invoice_id: { $type: "objectId" },
    },
  },
);

// Retrieve subscriptions belonging to a user.
subscriptionSchema.index({
  user_id: 1,
  status: 1,
  starts_at: 1,
});

// Find active and scheduled subscriptions by expiration.
subscriptionSchema.index({
  user_id: 1,
  status: 1,
  expires_at: 1,
});

// Retrieve subscriptions by plan.
subscriptionSchema.index({
  plan_id: 1,
  createdAt: -1,
});

// Retrieve admin grants for auditing.
subscriptionSchema.index({
  source: 1,
  "grant.granted_by_staff_id": 1,
  createdAt: -1,
});

// Prevent multiple active or scheduled lifetime grants per user.
subscriptionSchema.index(
  { user_id: 1 },
  {
    unique: true,
    partialFilterExpression: {
      source: SUBSCRIPTION_SOURCES.ADMIN_GRANT,
      status: {
        $in: [
          SUBSCRIPTION_STATUSES.ACTIVE,
          SUBSCRIPTION_STATUSES.SCHEDULED,
        ],
      },
    },
  },
);

// --------------------------------------------------
// Model registration
// --------------------------------------------------

const Subscription =
  models.Subscription || model("Subscription", subscriptionSchema);

export default Subscription;
