import mongoose from "mongoose";

import moneySchema from "./money.schema.js";

import { WALLET_TOP_UP_STATUSES } from "./financial.constants.js";

const { Schema, model, models } = mongoose;

const walletTopUpRequestSchema = new Schema(
  {
    user: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },

    amount: {
      type: moneySchema,
      required: true,
      immutable: true,
    },

    provider: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 80,
      match: [
        /^[a-z][a-z0-9_-]*$/,
        "Provider must be a valid lowercase identifier.",
      ],
      immutable: true,
    },

    providerReference: {
      type: String,
      trim: true,
      maxlength: 200,
      default: null,
      immutable: true,
    },

    senderName: {
      type: String,
      trim: true,
      maxlength: 150,
      default: null,
      immutable: true,
    },

    senderPhone: {
      type: String,
      trim: true,
      maxlength: 30,
      default: null,
      immutable: true,
    },

    userNote: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: null,
      immutable: true,
    },

    status: {
      type: String,
      required: true,
      enum: Object.values(WALLET_TOP_UP_STATUSES),
      default: WALLET_TOP_UP_STATUSES.PENDING,
    },

    reviewedBy: {
      type: Schema.Types.ObjectId,
      ref: "StaffProfile",
      default: null,
    },

    reviewedAt: {
      type: Date,
      default: null,
    },

    reviewNote: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: null,
    },

    rejectionReason: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: null,
    },

    transaction: {
      type: Schema.Types.ObjectId,
      ref: "Transaction",
      default: null,
    },

    idempotencyKey: {
      type: String,
      required: true,
      trim: true,
      maxlength: 150,
      immutable: true,
    },

    cancelledAt: {
      type: Date,
      default: null,
    },

    cancelledByUser: {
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

walletTopUpRequestSchema.pre("validate", function validateWalletTopUpRequest() {
  if (this.amount && this.amount.amount <= 0) {
    this.invalidate(
      "amount",
      "Wallet top-up amount must be greater than zero.",
    );
  }

  const isReviewed = [
    WALLET_TOP_UP_STATUSES.APPROVED,
    WALLET_TOP_UP_STATUSES.REJECTED,
  ].includes(this.status);

  if (isReviewed) {
    if (!this.reviewedBy) {
      this.invalidate(
        "reviewedBy",
        "A reviewed request must identify the reviewing staff member.",
      );
    }

    if (!this.reviewedAt) {
      this.invalidate(
        "reviewedAt",
        "A reviewed request must have a review date.",
      );
    }
  }

  if (this.status === WALLET_TOP_UP_STATUSES.APPROVED) {
    if (!this.transaction) {
      this.invalidate(
        "transaction",
        "An approved top-up request must reference its wallet transaction.",
      );
    }

    if (this.rejectionReason) {
      this.invalidate(
        "rejectionReason",
        "An approved request cannot have a rejection reason.",
      );
    }
  }

  if (this.status === WALLET_TOP_UP_STATUSES.REJECTED) {
    if (!this.rejectionReason) {
      this.invalidate(
        "rejectionReason",
        "A rejected request must include a rejection reason.",
      );
    }

    if (this.transaction) {
      this.invalidate(
        "transaction",
        "A rejected request cannot reference a wallet transaction.",
      );
    }
  }

  if (this.status === WALLET_TOP_UP_STATUSES.PENDING) {
    if (
      this.reviewedBy ||
      this.reviewedAt ||
      this.transaction ||
      this.rejectionReason
    ) {
      this.invalidate(
        "status",
        "A pending request cannot contain review or transaction data.",
      );
    }
  }

  if (this.status === WALLET_TOP_UP_STATUSES.CANCELLED) {
    if (!this.cancelledAt || !this.cancelledByUser) {
      this.invalidate(
        "cancelledByUser",
        "A cancelled request must identify the user and cancellation date.",
      );
    }

    if (isReviewed || this.transaction) {
      this.invalidate(
        "status",
        "A reviewed or processed request cannot be cancelled.",
      );
    }
  }

  if (
    this.status !== WALLET_TOP_UP_STATUSES.CANCELLED &&
    (this.cancelledAt || this.cancelledByUser)
  ) {
    this.invalidate(
      "cancelledAt",
      "Cancellation details are only valid for cancelled requests.",
    );
  }
});

// Prevent duplicate request submissions.
walletTopUpRequestSchema.index(
  { idempotencyKey: 1 },
  {
    unique: true,
    name: "wallet_top_up_idempotency_unique",
  },
);

// Prevent the same provider transfer reference from being reused.
walletTopUpRequestSchema.index(
  { provider: 1, providerReference: 1 },
  {
    unique: true,
    partialFilterExpression: {
      providerReference: { $type: "string" },
    },
    name: "wallet_top_up_provider_reference_unique",
  },
);

walletTopUpRequestSchema.index(
  { user: 1, createdAt: -1 },
  { name: "wallet_top_up_user_created" },
);

walletTopUpRequestSchema.index(
  { status: 1, createdAt: 1 },
  { name: "wallet_top_up_status_created" },
);

walletTopUpRequestSchema.index(
  { reviewedBy: 1, reviewedAt: -1 },
  { name: "wallet_top_up_reviewer_lookup" },
);

const WalletTopUpRequest =
  models.WalletTopUpRequest ||
  model("WalletTopUpRequest", walletTopUpRequestSchema);

export default WalletTopUpRequest;
