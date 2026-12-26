
import mongoose from "mongoose";

const { Schema, model, models } = mongoose;

export const COUPON_RESERVATION_STATUSES = Object.freeze({
  RESERVED: "reserved",
  REDEEMED: "redeemed",
  RELEASED: "released",
});

const couponReservationSchema = new Schema(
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

    status: {
      type: String,
      enum: Object.values(COUPON_RESERVATION_STATUSES),
      default: COUPON_RESERVATION_STATUSES.RESERVED,
      required: true,
    },

    reservedAt: {
      type: Date,
      required: true,
      default: Date.now,
      immutable: true,
    },

    redeemedAt: {
      type: Date,
      default: null,
    },

    releasedAt: {
      type: Date,
      default: null,
    },

    releaseReason: {
      type: String,
      trim: true,
      maxlength: 200,
      default: null,
    },
  },
  {
    timestamps: true,
    strict: "throw",
    versionKey: false,
  },
);

couponReservationSchema.pre("validate", function () {
  if (this.status === COUPON_RESERVATION_STATUSES.RESERVED) {
    if (this.redeemedAt || this.releasedAt || this.releaseReason) {
      this.invalidate(
        "status",
        "Reserved reservations cannot contain redemption or release details.",
      );
    }
  }

  if (this.status === COUPON_RESERVATION_STATUSES.REDEEMED) {
    if (!this.redeemedAt) {
      this.invalidate(
        "redeemedAt",
        "Redemption date is required for redeemed reservations.",
      );
    }

    if (this.releasedAt || this.releaseReason) {
      this.invalidate(
        "status",
        "Redeemed reservations cannot contain release details.",
      );
    }

    if (this.redeemedAt && this.redeemedAt < this.reservedAt) {
      this.invalidate(
        "redeemedAt",
        "Redemption date cannot precede reservation date.",
      );
    }
  }

  if (this.status === COUPON_RESERVATION_STATUSES.RELEASED) {
    if (!this.releasedAt) {
      this.invalidate(
        "releasedAt",
        "Release date is required for released reservations.",
      );
    }

    if (!this.releaseReason) {
      this.invalidate(
        "releaseReason",
        "Release reason is required for released reservations.",
      );
    }

    if (this.redeemedAt) {
      this.invalidate(
        "status",
        "Released reservations cannot contain redemption details.",
      );
    }

    if (this.releasedAt && this.releasedAt < this.reservedAt) {
      this.invalidate(
        "releasedAt",
        "Release date cannot precede reservation date.",
      );
    }
  }
});

// A single invoice can have only one coupon reservation.
couponReservationSchema.index(
  { invoice: 1 },
  {
    unique: true,
    name: "coupon_reservation_invoice_unique",
  },
);

// Find reservations belonging to a specific assignment.
couponReservationSchema.index({
  couponAssignment: 1,
  status: 1,
  reservedAt: -1,
});

// List a user's reservation history.
couponReservationSchema.index({
  user: 1,
  status: 1,
  reservedAt: -1,
});

const CouponReservation =
  models.CouponReservation ||
  model("CouponReservation", couponReservationSchema);

export default CouponReservation;
