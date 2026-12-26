import mongoose from "mongoose";

const { Schema, model, models } = mongoose;

export const COUPON_ASSIGNMENT_STATUSES = Object.freeze({
  ACTIVE: "active",
  REVOKED: "revoked",
});

const couponAssignmentSchema = new Schema(
  {
    coupon: {
      type: Schema.Types.ObjectId,
      ref: "Coupon",
      required: true,
      immutable: true,
    },

    user: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },

    // Original quantity granted to this user.
    grantedQuantity: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isSafeInteger,
        message: "Granted quantity must be a safe integer.",
      },
      immutable: true,
    },

    // Quantity available for new reservations.
    remainingQuantity: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: Number.isSafeInteger,
        message: "Remaining quantity must be a safe integer.",
      },
    },

    // Quantity currently reserved by unpaid invoices.
    reservedQuantity: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: {
        validator: Number.isSafeInteger,
        message: "Reserved quantity must be a safe integer.",
      },
    },

    status: {
      type: String,
      enum: Object.values(COUPON_ASSIGNMENT_STATUSES),
      default: COUPON_ASSIGNMENT_STATUSES.ACTIVE,
      required: true,
    },

    assignedAt: {
      type: Date,
      required: true,
      default: Date.now,
      immutable: true,
    },

    validFrom: {
      type: Date,
      required: true,
      default: Date.now,
      immutable: true,
    },

    validUntil: {
      type: Date,
      default: null,
    },

    assignedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
      immutable: true,
    },

    revokedAt: {
      type: Date,
      default: null,
    },

    revokedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    revocationReason: {
      type: String,
      trim: true,
      maxlength: 500,
      default: null,
    },
  },
  {
    timestamps: true,
    strict: "throw",
    versionKey: false,
  },
);


couponAssignmentSchema.pre("validate", function () {
  // Remaining quantity cannot exceed the originally granted quantity.
  if (
    Number.isSafeInteger(this.grantedQuantity) &&
    Number.isSafeInteger(this.remainingQuantity) &&
    this.remainingQuantity > this.grantedQuantity
  ) {
    this.invalidate(
      "remainingQuantity",
      "Remaining quantity cannot exceed granted quantity.",
    );
  }

  // Available and reserved quantities cannot exceed the granted quantity.
  const quantities = [
    this.grantedQuantity,
    this.remainingQuantity,
    this.reservedQuantity,
  ];

  if (quantities.every(Number.isSafeInteger)) {
    const allocatedQuantity = this.remainingQuantity + this.reservedQuantity;

    if (allocatedQuantity > this.grantedQuantity) {
      this.invalidate(
        "reservedQuantity",
        "Remaining and reserved quantities cannot exceed granted quantity.",
      );
    }
  }

  // Assignment validity period.
  if (this.validUntil && this.validUntil <= this.validFrom) {
    this.invalidate(
      "validUntil",
      "Assignment expiration must be after its start date.",
    );
  }

  // Assignment revocation rules.
  if (this.status === COUPON_ASSIGNMENT_STATUSES.REVOKED) {
    if (!this.revokedAt) {
      this.invalidate(
        "revokedAt",
        "Revocation date is required for revoked assignments.",
      );
    }
  } else if (this.revokedAt || this.revokedBy || this.revocationReason) {
    this.invalidate(
      "status",
      "Revocation details are only allowed for revoked assignments.",
    );
  }
});

// Find available grants for a specific user and coupon.
// FIFO: oldest assignment first, then _id as deterministic tie-breaker.
couponAssignmentSchema.index({
  coupon: 1,
  user: 1,
  status: 1,
  validUntil: 1,
  assignedAt: 1,
  _id: 1,
});

// List a user's assignments.
couponAssignmentSchema.index({
  user: 1,
  status: 1,
  assignedAt: -1,
});

const CouponAssignment =
  models.CouponAssignment || model("CouponAssignment", couponAssignmentSchema);

export default CouponAssignment;

/*
Design notes:
- grantedQuantity is immutable after assignment creation.
- remainingQuantity represents uses available for new reservations.
- reservedQuantity represents uses reserved by unpaid invoices.
- Redeemed quantity is derived:
  grantedQuantity - remainingQuantity - reservedQuantity.
- Remaining and reserved quantities cannot be negative.
- Their sum cannot exceed the original granted quantity.
- A zero remaining quantity does not mean the assignment is revoked.
- Expiration is determined by dates, without daily updates.
- Revocation is independent and preserves its history.
- Quantity changes must be performed atomically by services
  inside MongoDB transactions.
*/
