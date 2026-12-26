/*
هذا النموذج مسؤول عن تعريف أسعار خدمات Propix، وليس عن إنشاء الفواتير أو تنفيذ الدفع.

سيكون قادراً على تمثيل:
- رسوم نشر العقارات بنسبة مئوية.
- الاشتراكات السنوية.
- الخدمات ذات السعر الثابت.
- الأسعار ذات المدة المحددة.
- تفعيل وتعطيل الأسعار دون حذفها.
*/


import mongoose from "mongoose";

import {
  CURRENCIES,
  PRICING_INTERVALS,
  PRICING_TARGETS,
  PRICING_TYPES,
} from "./financial.constants.js";

const { Schema, model, models } = mongoose;

const pricingSchema = new Schema(
  {
    code: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      immutable: true,
      maxlength: 80,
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
    },

    description: {
      type: String,
      trim: true,
      maxlength: 1000,
    },

    target: {
      type: String,
      required: true,
      enum: Object.values(PRICING_TARGETS),
    },

    type: {
      type: String,
      required: true,
      enum: Object.values(PRICING_TYPES),
    },

    // Used when type is fixed.
    amount: {
      type: Number,
      min: 0,
      validate: {
        validator(value) {
          return value == null || Number.isSafeInteger(value);
        },
        message: "Amount must be a safe integer.",
      },
    },

    // Used when type is percentage.
    // 1000 basis points = 10%.
    rateBps: {
      type: Number,
      min: 1,
      max: 10000,
      validate: {
        validator(value) {
          return value == null || Number.isSafeInteger(value);
        },
        message: "Rate must be an integer.",
      },
    },

    currency: {
      type: String,
      uppercase: true,
      trim: true,
      enum: CURRENCIES,
      default: "USD",
    },

    interval: {
      type: String,
      required: true,
      enum: Object.values(PRICING_INTERVALS),
      default: PRICING_INTERVALS.ONE_TIME,
    },

    durationDays: {
      type: Number,
      min: 1,
      default: null,
    },

    freeTrialDays: {
      type: Number,
      min: 0,
      default: 0,
    },

    minimumAmount: {
      type: Number,
      min: 0,
      default: null,
      validate: {
        validator(value) {
          return value == null || Number.isSafeInteger(value);
        },
        message: "Minimum amount must be a safe integer.",
      },
    },

    maximumAmount: {
      type: Number,
      min: 0,
      default: null,
      validate: {
        validator(value) {
          return value == null || Number.isSafeInteger(value);
        },
        message: "Maximum amount must be a safe integer.",
      },
    },

    isActive: {
      type: Boolean,
      default: true,
    },

    effectiveFrom: {
      type: Date,
      default: Date.now,
    },

    effectiveUntil: {
      type: Date,
      default: null,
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

pricingSchema.pre("validate", function () {

  if (
    this.target === PRICING_TARGETS.SUBSCRIPTION_PLAN &&
    this.type !== PRICING_TYPES.FIXED
  ) {
    this.invalidate(
      "type",
      "Subscription plan pricing must use fixed pricing.",
    );
  }
  
  if (this.type === PRICING_TYPES.FIXED) {
    if (this.amount == null) {
      this.invalidate(
        "amount",
        "Amount is required for fixed pricing.",
      );
    }

    if (this.rateBps != null) {
      this.invalidate(
        "rateBps",
        "Percentage rate is not allowed for fixed pricing.",
      );
    }
  }

  if (this.type === PRICING_TYPES.PERCENTAGE) {
    if (this.rateBps == null) {
      this.invalidate(
        "rateBps",
        "Rate is required for percentage pricing.",
      );
    }

    if (this.amount != null) {
      this.invalidate(
        "amount",
        "Fixed amount is not allowed for percentage pricing.",
      );
    }
  }

  if (
    this.minimumAmount != null &&
    this.maximumAmount != null &&
    this.minimumAmount > this.maximumAmount
  ) {
    this.invalidate(
      "maximumAmount",
      "Maximum amount cannot be lower than minimum amount.",
    );
  }

  if (
    this.effectiveUntil &&
    this.effectiveFrom &&
    this.effectiveUntil <= this.effectiveFrom
  ) {
    this.invalidate(
      "effectiveUntil",
      "Effective end date must be after start date.",
    );
  }
});

pricingSchema.index(
  { code: 1 },
  { unique: true },
);

pricingSchema.index({
  target: 1,
  isActive: 1,
  effectiveFrom: 1,
  effectiveUntil: 1,
});

const Pricing =
  models.Pricing || model("Pricing", pricingSchema);

export default Pricing;
