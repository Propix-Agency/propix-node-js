import mongoose from "mongoose";

import {
  localizedNameField,
  localizedDescriptionField,
  localizedTextSchemaPlugin,
} from "../shared/localization/localizedText.schema.js";

const { Schema, model, models } = mongoose;

// Subscription plan entitlement subdocument.
const planEntitlementSchema = new Schema(
  {
    entitlement_id: {
      type: Schema.Types.ObjectId,
      ref: "Entitlement",
      required: true,
    },

    // The service layer verifies that this value matches
    // the referenced Entitlement.value_type.
    value: {
      type: Schema.Types.Mixed,
      required: true,
      validate: {
        validator(value) {
          return (
            typeof value === "boolean" ||
            (typeof value === "number" &&
              Number.isSafeInteger(value) &&
              value >= 0)
          );
        },
        message:
          "Entitlement value must be a boolean or a non-negative safe integer.",
      },
    },
  },
  {
    _id: false,
    strict: "throw",
  },
);

// Main subscription plan schema.
const subscriptionPlanSchema = new Schema(
  {
    category_id: {
      type: Schema.Types.ObjectId,
      ref: "SubscriptionCategory",
      required: true,
    },

    // Admin-only plans are granted by authorized staff.
    // Their nature cannot be changed after creation.
    is_admin_only: {
      type: Boolean,
      default: false,
      required: true,
      immutable: true,
    },

    // Commercial plans require pricing.
    // Admin-only plans must not have pricing.
    pricing_id: {
      type: Schema.Types.ObjectId,
      ref: "Pricing",
      default: null,
      required: function () {
        return !this.is_admin_only;
      },
      validate: {
        validator(value) {
          return !this.is_admin_only || value == null;
        },
        message: "Admin-only subscription plans cannot have pricing.",
      },
    },

    name: localizedNameField,

    slug: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      match: [
        /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
        "Slug must contain lowercase English letters, numbers, and hyphens only.",
      ],
      maxlength: 100,
    },

    description: {
      ...localizedDescriptionField,
      default: null,
    },

    entitlements: {
      type: [planEntitlementSchema],
      default: [],
      validate: {
        validator(entitlements) {
          if (!Array.isArray(entitlements)) {
            return false;
          }

          const entitlementIds = [];

          for (const item of entitlements) {
            if (!item || !item.entitlement_id) {
              return false;
            }

            const value = item.value;

            const validValue =
              typeof value === "boolean" ||
              (typeof value === "number" &&
                Number.isSafeInteger(value) &&
                value >= 0);

            if (!validValue) {
              return false;
            }

            entitlementIds.push(item.entitlement_id.toString());
          }

          return new Set(entitlementIds).size === entitlementIds.length;
        },

        message:
          "Entitlements must have unique references and valid boolean or non-negative safe integer values.",
      },
    },

    is_active: {
      type: Boolean,
      default: true,
      required: true,
    },

    sort_order: {
      type: Number,
      default: 0,
      required: true,
      min: 0,
      validate: {
        validator: Number.isSafeInteger,
        message: "Sort order must be a safe integer.",
      },
    },
  },
  {
    timestamps: true,
    strict: "throw",
    versionKey: false,
  },
);

// Reject unknown entitlement fields before Mongoose casts
// array elements into entitlement subdocuments.
const entitlementsPath = subscriptionPlanSchema.path("entitlements");

const originalEntitlementsCast = entitlementsPath.cast;

entitlementsPath.cast = function (
  value,
  document,
  init,
  previousValue,
  options,
) {
  if (Array.isArray(value)) {
    const allowedFields = new Set(["entitlement_id", "value"]);

    for (const entitlement of value) {
      if (
        entitlement &&
        typeof entitlement === "object" &&
        !Array.isArray(entitlement)
      ) {
        const rawEntitlement =
          typeof entitlement.toObject === "function"
            ? entitlement.toObject()
            : entitlement;

        const unknownFields = Object.keys(rawEntitlement).filter(
          (field) => !allowedFields.has(field),
        );

        if (unknownFields.length > 0) {
          throw new Error(
            `Unknown entitlement fields: ${unknownFields.join(", ")}`,
          );
        }
      }
    }
  }

  return originalEntitlementsCast.call(
    this,
    value,
    document,
    init,
    previousValue,
    options,
  );
};

// Localization validation and update protection.
subscriptionPlanSchema.plugin(localizedTextSchemaPlugin);

// Indexes.
subscriptionPlanSchema.index({ slug: 1 }, { unique: true });

subscriptionPlanSchema.index({
  category_id: 1,
  is_active: 1,
  sort_order: 1,
});

subscriptionPlanSchema.index({
  pricing_id: 1,
});

// Model registration.
const SubscriptionPlan =
  models.SubscriptionPlan || model("SubscriptionPlan", subscriptionPlanSchema);

export default SubscriptionPlan;
