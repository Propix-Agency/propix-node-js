import mongoose from "mongoose";

import moneySchema from "./money.schema.js";

const { Schema, model, models } = mongoose;

const couponRedemptionSchema = new Schema(
  {
    coupon: {
      type: Schema.Types.ObjectId,
      ref: "Coupon",
      required: true,
      immutable: true,
    },

    couponAssignment: {
      type: Schema.Types.ObjectId,
      ref: "CouponAssignment",
      required: true,
      immutable: true,
    },

    couponReservation: {
      type: Schema.Types.ObjectId,
      ref: "CouponReservation",
      required: true,
      immutable: true,
    },

    user: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },

    invoice: {
      type: Schema.Types.ObjectId,
      ref: "Invoice",
      required: true,
      immutable: true,
    },

    payment: {
      type: Schema.Types.ObjectId,
      ref: "Payment",
      required: true,
      immutable: true,
    },

    couponCode: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 40,
      immutable: true,
    },

    discount: {
      type: moneySchema,
      required: true,
      immutable: true,
    },

    redeemedAt: {
      type: Date,
      required: true,
      default: Date.now,
      immutable: true,
    },
  },
  {
    timestamps: true,
    strict: "throw",
    versionKey: false,
  },
);

couponRedemptionSchema.pre("validate", function () {
  if (this.discount && this.discount.amount <= 0) {
    this.invalidate(
      "discount",
      "Coupon redemption discount must be greater than zero.",
    );
  }
});

// A coupon can be redeemed only once per invoice.
couponRedemptionSchema.index(
  { invoice: 1 },
  {
    unique: true,
    name: "coupon_redemption_invoice_unique",
  },
);

// A payment can create only one coupon redemption.
couponRedemptionSchema.index(
  { payment: 1 },
  {
    unique: true,
    name: "coupon_redemption_payment_unique",
  },
);

// Supports per-user usage checks and redemption history.
couponRedemptionSchema.index({
  coupon: 1,
  user: 1,
  redeemedAt: -1,
});

const CouponRedemption =
  models.CouponRedemption ||
  model("CouponRedemption", couponRedemptionSchema);

export default CouponRedemption;
