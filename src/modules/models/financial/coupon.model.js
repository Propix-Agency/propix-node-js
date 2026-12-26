/*
This model manages coupons and campaign usage limits.

It supports:
- Percentage discounts.
- Fixed monetary discounts.
- Minimum purchase requirements.
- Maximum discount limits.
- Validity periods.
- Global campaign usage limits.
- Reserved campaign usage for unpaid invoices.
- Applicable pricing targets.
- Coupon activation and deactivation.

Usage accounting:
- usageCount: Successfully redeemed uses.
- reservedUsageCount: Uses reserved by unpaid invoices.
- usageLimit: Maximum total campaign uses; null means unlimited.

The following invariant must always hold when usageLimit is defined:

usageCount + reservedUsageCount <= usageLimit

Usage counters are managed by financial services using atomic
updates and MongoDB transactions, not directly by this schema.
*/

import mongoose from "mongoose";

import {
  COUPON_TYPES,
  CURRENCIES,
  PRICING_TARGETS,
} from "./financial.constants.js";

const { Schema, model, models } = mongoose;

const couponSchema = new Schema(
  {
    code: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 40,
    },

    description: {
      type: String,
      trim: true,
      maxlength: 500,
    },

    type: {
      type: String,
      required: true,
      enum: Object.values(COUPON_TYPES),
    },

    // Percentage discount in basis points.
    discountRateBps: {
      type: Number,
      min: 1,
      max: 10000,
      default: null,
      validate: {
        validator(value) {
          return value == null || Number.isSafeInteger(value);
        },
        message: "Discount rate must be an integer.",
      },
    },

    // Fixed discount in minor currency units.
    discountAmount: {
      type: Number,
      min: 1,
      default: null,
      validate: {
        validator(value) {
          return value == null || Number.isSafeInteger(value);
        },
        message: "Discount amount must be a safe integer.",
      },
    },

    currency: {
      type: String,
      uppercase: true,
      trim: true,
      enum: CURRENCIES,
      default: "USD",
    },

    maximumDiscount: {
      type: Number,
      min: 1,
      default: null,
      validate: {
        validator(value) {
          return value == null || Number.isSafeInteger(value);
        },
        message: "Maximum discount must be a safe integer.",
      },
    },

    minimumPurchase: {
      type: Number,
      min: 0,
      default: 0,
      validate: {
        validator(value) {
          return Number.isSafeInteger(value);
        },
        message: "Minimum purchase must be a safe integer.",
      },
    },

    applicableTargets: {
      type: [
        {
          type: String,
          enum: Object.values(PRICING_TARGETS),
        },
      ],
      default: [],
    },

    // Maximum total campaign redemptions. Null means unlimited.
    usageLimit: {
      type: Number,
      min: 1,
      default: null,
      validate: {
        validator(value) {
          return value == null || Number.isSafeInteger(value);
        },
        message: "Usage limit must be a safe integer.",
      },
    },

    // Successfully redeemed campaign uses.
    usageCount: {
      type: Number,
      min: 0,
      default: 0,
      validate: {
        validator: Number.isSafeInteger,
        message: "Usage count must be a safe integer.",
      },
    },

    // Uses reserved by invoices awaiting successful payment.
    reservedUsageCount: {
      type: Number,
      min: 0,
      default: 0,
      validate: {
        validator: Number.isSafeInteger,
        message: "Reserved usage count must be a safe integer.",
      },
    },

    // Temporarily retained until service migration is complete.
    perUserLimit: {
      type: Number,
      min: 1,
      default: 1,
    },

    validFrom: {
      type: Date,
      required: true,
      default: Date.now,
    },

    validUntil: {
      type: Date,
      default: null,
    },

    isActive: {
      type: Boolean,
      default: true,
    },

    createdBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  {
    timestamps: true,
    strict: "throw",
    versionKey: false,
  },
);


couponSchema.pre("validate", function () {
  if (this.type === COUPON_TYPES.PERCENTAGE) {
    if (this.discountRateBps == null) {
      this.invalidate(
        "discountRateBps",
        "Discount rate is required for percentage coupons.",
      );
    }

    if (this.discountAmount != null) {
      this.invalidate(
        "discountAmount",
        "Fixed discount is not allowed for percentage coupons.",
      );
    }
  }

  if (this.type === COUPON_TYPES.FIXED) {
    if (this.discountAmount == null) {
      this.invalidate(
        "discountAmount",
        "Discount amount is required for fixed coupons.",
      );
    }

    if (this.discountRateBps != null) {
      this.invalidate(
        "discountRateBps",
        "Percentage rate is not allowed for fixed coupons.",
      );
    }
  }

  if (this.validUntil && this.validUntil <= this.validFrom) {
    this.invalidate(
      "validUntil",
      "Coupon expiration must be after its start date.",
    );
  }

  // Successfully redeemed usage cannot exceed the campaign limit.
  if (
    this.usageLimit != null &&
    Number.isSafeInteger(this.usageCount) &&
    this.usageCount > this.usageLimit
  ) {
    this.invalidate("usageCount", "Usage count cannot exceed usage limit.");
  }

  // Redeemed and reserved usage cannot exceed the campaign limit.
  if (
    this.usageLimit != null &&
    Number.isSafeInteger(this.usageCount) &&
    Number.isSafeInteger(this.reservedUsageCount)
  ) {
    const allocatedUsage = this.usageCount + this.reservedUsageCount;

    if (allocatedUsage > this.usageLimit) {
      this.invalidate(
        "reservedUsageCount",
        "Redeemed and reserved usage cannot exceed the usage limit.",
      );
    }
  }
});

couponSchema.index({ code: 1 }, { unique: true });

couponSchema.index({
  isActive: 1,
  validFrom: 1,
  validUntil: 1,
});

couponSchema.index({
  applicableTargets: 1,
  isActive: 1,
});

const Coupon = models.Coupon || model("Coupon", couponSchema);

export default Coupon;
