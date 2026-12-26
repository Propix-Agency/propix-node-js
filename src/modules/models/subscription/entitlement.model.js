
import mongoose from "mongoose";

import {
  localizedNameField,
  localizedDescriptionField,
  localizedTextSchemaPlugin,
} from "../shared/localization/localizedText.schema.js";

import {
  ENTITLEMENT_VALUE_TYPES,
  ENTITLEMENT_AGGREGATION_POLICIES,
  ENTITLEMENT_AGGREGATION_POLICIES_BY_TYPE,
} from "./subscription.constants.js";

const entitlementSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      immutable: true,
      match: [
        /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/,
        "Entitlement key must contain lowercase English letters, numbers, and underscores only.",
      ],
      maxlength: 100,
    },

    name: localizedNameField,

    description: {
      ...localizedDescriptionField,
      default: null,
    },

    value_type: {
      type: String,
      required: true,
      enum: Object.values(ENTITLEMENT_VALUE_TYPES),
    },

    aggregation_policy: {
      type: String,
      required: true,
      enum: Object.values(ENTITLEMENT_AGGREGATION_POLICIES),
      validate: {
        validator(value) {
          const allowedPolicies =
            ENTITLEMENT_AGGREGATION_POLICIES_BY_TYPE[
              this.value_type
            ];

          return (
            Array.isArray(allowedPolicies) &&
            allowedPolicies.includes(value)
          );
        },
        message:
          "Aggregation policy is not compatible with the entitlement value type.",
      },
    },

    unit: {
      type: String,
      trim: true,
      lowercase: true,
      default: null,
      maxlength: 40,
      match: [
        /^[a-z][a-z0-9_]*$/,
        "Unit must contain lowercase English letters, numbers, and underscores only.",
      ],
      validate: {
        validator(value) {
          return (
            this.value_type === ENTITLEMENT_VALUE_TYPES.NUMBER ||
            value == null
          );
        },
        message: "Boolean entitlements cannot have a unit.",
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

entitlementSchema.plugin(localizedTextSchemaPlugin);

entitlementSchema.index(
  { key: 1 },
  { unique: true },
);

entitlementSchema.index({
  is_active: 1,
  sort_order: 1,
});

const Entitlement =
  mongoose.models.Entitlement ||
  mongoose.model("Entitlement", entitlementSchema);

export default Entitlement;
