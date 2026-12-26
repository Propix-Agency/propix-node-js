
import mongoose from "mongoose";

import {
  CURRENCIES,
  TAX_FIXED_AMOUNT_BASES,
  TAX_RATE_TYPES,
  TAX_TARGETS,
  TAX_TYPES,
} from "./financial.constants.js";

const { Schema, model, models } = mongoose;

/*
 * A tax definition describes a tax rule.
 * Calculations and application policies belong to Tax Service.
 */

const taxJurisdictionSchema = new Schema(
  {
    countryCode: {
      type: String,
      trim: true,
      uppercase: true,
      match: [
        /^[A-Z]{2}$/,
        "Country code must be a valid two-letter ISO country code.",
      ],
    },

    region: {
      type: String,
      trim: true,
      maxlength: 100,
    },

    city: {
      type: String,
      trim: true,
      maxlength: 100,
    },
  },
  {
    _id: false,
    id: false,
    strict: "throw",
  },
);

const taxSchema = new Schema(
  {
    code: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      immutable: true,
      maxlength: 80,
      match: [
        /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/,
        "Tax code must contain lowercase English letters, numbers, and underscores only.",
      ],
    },

    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },

    nameAr: {
      type: String,
      trim: true,
      maxlength: 120,
      default: null,
    },

    description: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: null,
    },

    taxType: {
      type: String,
      required: true,
      enum: Object.values(TAX_TYPES),
    },

    rateType: {
      type: String,
      required: true,
      enum: Object.values(TAX_RATE_TYPES),
    },

    // Percentage rate in basis points.
    // No legal maximum is assumed by this model.
    rateBps: {
      type: Number,
      min: 1,
      default: null,
      validate: {
        validator(value) {
          return value == null || Number.isSafeInteger(value);
        },
        message: "Tax rate must be a positive safe integer.",
      },
    },

    // Fixed tax amount in minor currency units.
    amount: {
      type: Number,
      min: 1,
      default: null,
      validate: {
        validator(value) {
          return value == null || Number.isSafeInteger(value);
        },
        message: "Tax amount must be a positive safe integer.",
      },
    },

    currency: {
      type: String,
      uppercase: true,
      trim: true,
      enum: CURRENCIES,
      default: null,
    },

    fixedAmountBasis: {
      type: String,
      enum: Object.values(TAX_FIXED_AMOUNT_BASES),
      default: null,
    },

    applicableTargets: {
      type: [
        {
          type: String,
          enum: Object.values(TAX_TARGETS),
        },
      ],
      default: [],
      validate: {
        validator(targets) {
          return new Set(targets).size === targets.length;
        },
        message: "Applicable tax targets must not contain duplicates.",
      },
    },

    jurisdiction: {
      type: taxJurisdictionSchema,
      default: null,
    },

    priority: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: {
        validator: Number.isSafeInteger,
        message: "Tax priority must be a non-negative safe integer.",
      },
    },

    effectiveFrom: {
      type: Date,
      required: true,
      default: Date.now,
    },

    effectiveUntil: {
      type: Date,
      default: null,
    },

    isActive: {
      type: Boolean,
      required: true,
      default: true,
    },

    metadata: {
      type: Schema.Types.Mixed,
      default: undefined,
    },
  },
  {
    timestamps: true,
    strict: "throw",
    versionKey: false,
  },
);

taxSchema.pre("validate", function () {
  if (this.rateType === TAX_RATE_TYPES.PERCENTAGE) {
    if (this.rateBps == null) {
      this.invalidate(
        "rateBps",
        "Tax rate is required for percentage taxes.",
      );
    }

    if (this.amount != null) {
      this.invalidate(
        "amount",
        "Fixed amount is not allowed for percentage taxes.",
      );
    }

    if (this.currency != null) {
      this.invalidate(
        "currency",
        "Currency is not applicable to percentage taxes.",
      );
    }

    if (this.fixedAmountBasis != null) {
      this.invalidate(
        "fixedAmountBasis",
        "Fixed amount basis is not applicable to percentage taxes.",
      );
    }
  }

  if (this.rateType === TAX_RATE_TYPES.FIXED) {
    if (this.amount == null) {
      this.invalidate(
        "amount",
        "Amount is required for fixed taxes.",
      );
    }

    if (this.currency == null) {
      this.invalidate(
        "currency",
        "Currency is required for fixed taxes.",
      );
    }

    if (this.fixedAmountBasis == null) {
      this.invalidate(
        "fixedAmountBasis",
        "Fixed amount basis is required for fixed taxes.",
      );
    }

    if (this.rateBps != null) {
      this.invalidate(
        "rateBps",
        "Percentage rate is not allowed for fixed taxes.",
      );
    }
  }

  if (
    this.effectiveUntil &&
    this.effectiveFrom &&
    this.effectiveUntil <= this.effectiveFrom
  ) {
    this.invalidate(
      "effectiveUntil",
      "Tax expiration must be after its effective start date.",
    );
  }
});

taxSchema.index(
  { code: 1 },
  { unique: true },
);

taxSchema.index({
  isActive: 1,
  taxType: 1,
  effectiveFrom: 1,
  effectiveUntil: 1,
});

taxSchema.index({
  applicableTargets: 1,
  isActive: 1,
});

taxSchema.index({
  "jurisdiction.countryCode": 1,
  "jurisdiction.region": 1,
  "jurisdiction.city": 1,
  isActive: 1,
});

const Tax = models.Tax || model("Tax", taxSchema);

export default Tax;
