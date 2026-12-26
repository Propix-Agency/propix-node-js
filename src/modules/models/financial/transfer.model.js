/*
يمثل التحويل بين محفظتين.

كل تحويل ناجح يجب أن ينتج حركتين ماليتين:
1. DEBIT من محفظة المرسل.
2. CREDIT إلى محفظة المستلم.
ويجب تنفيذ العمليات الثلاث (خصم الرصيد، إضافة الرصيد، اعتماد التحويل) داخل MongoDB Transaction واحدة.
*/
import mongoose from "mongoose";

import moneySchema from "./money.schema.js";

import {
  TRANSFER_STATUSES,
} from "./financial.constants.js";

const { Schema, model, models } = mongoose;

const transferSchema = new Schema(
  {
    fromWallet: {
      type: Schema.Types.ObjectId,
      ref: "Wallet",
      required: true,
      immutable: true,
    },

    toWallet: {
      type: Schema.Types.ObjectId,
      ref: "Wallet",
      required: true,
      immutable: true,
    },

    fromUser: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },

    toUser: {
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

    status: {
      type: String,
      required: true,
      enum: Object.values(TRANSFER_STATUSES),
      default: TRANSFER_STATUSES.PENDING,
    },

    debitTransaction: {
      type: Schema.Types.ObjectId,
      ref: "Transaction",
      default: null,
    },

    creditTransaction: {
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

    description: {
      type: String,
      trim: true,
      maxlength: 500,
      default: null,
    },

    failureReason: {
      type: String,
      trim: true,
      maxlength: 500,
      default: null,
    },

    completedAt: {
      type: Date,
      default: null,
    },

    createdBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
      immutable: true,
    },
  },
  {
    timestamps: true,
    strict: "throw",
  },
);

transferSchema.pre("validate", function () {
  if (
    this.fromWallet &&
    this.toWallet &&
    this.fromWallet.equals(this.toWallet)
  ) {
    this.invalidate(
      "toWallet",
      "Source and destination wallets must be different.",
    );
  }

  if (
    this.amount &&
    this.amount.amount <= 0
  ) {
    this.invalidate(
      "amount",
      "Transfer amount must be greater than zero.",
    );
  }

  if (
    this.status === TRANSFER_STATUSES.COMPLETED
  ) {
    if (!this.debitTransaction || !this.creditTransaction) {
      this.invalidate(
        "debitTransaction",
        "Completed transfers must have both financial transactions.",
      );
    }

    if (!this.completedAt) {
      this.invalidate(
        "completedAt",
        "Completed transfers must have a completion date.",
      );
    }
  }
});

transferSchema.index(
  { idempotencyKey: 1 },
  { unique: true },
);

transferSchema.index({
  fromUser: 1,
  createdAt: -1,
});

transferSchema.index({
  toUser: 1,
  createdAt: -1,
});

transferSchema.index({
  status: 1,
  createdAt: -1,
});

const Transfer =
  models.Transfer || model("Transfer", transferSchema);

export default Transfer;
