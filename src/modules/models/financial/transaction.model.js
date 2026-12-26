/*
هذا النموذج هو دفتر الحركات المالية (Financial Ledger).

كل عملية مالية ناجحة تنتج سجلاً مستقلاً، سواء كانت:
- إضافة رصيد.
- خصم رصيد.
- تحويل أموال.
- استرداد مبلغ.
- تصحيح حركة سابقة.
لن نسمح بتعديل أو حذف سجلات الحركات بعد إنشائها.

ملاحظة: قيد منع التعديل والحذف يحمي عمليات Mongoose المعتادة،
 لكنه ليس بديلاً عن حماية صلاحيات قاعدة البيانات نفسها.
  يجب ألا يمتلك التطبيق أو المستخدم العادي صلاحيات مباشرة لتغيير سجلات دفتر الحركات.
*/
import mongoose from "mongoose";

import moneySchema from "./money.schema.js";

import {
  TRANSACTION_SOURCES,
  TRANSACTION_STATUSES,
  TRANSACTION_TYPES,
} from "./financial.constants.js";

const { Schema, model, models } = mongoose;

const transactionSchema = new Schema(
  {
    wallet: {
      type: Schema.Types.ObjectId,
      ref: "Wallet",
      required: true,
      immutable: true,
    },

    user: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },

    type: {
      type: String,
      required: true,
      enum: Object.values(TRANSACTION_TYPES),
      immutable: true,
    },

    source: {
      type: String,
      required: true,
      enum: Object.values(TRANSACTION_SOURCES),
      immutable: true,
    },

    amount: {
      type: moneySchema,
      required: true,
      immutable: true,
    },

    balanceBefore: {
      type: moneySchema,
      required: true,
      immutable: true,
    },

    balanceAfter: {
      type: moneySchema,
      required: true,
      immutable: true,
    },

    status: {
      type: String,
      required: true,
      enum: Object.values(TRANSACTION_STATUSES),
      default: TRANSACTION_STATUSES.COMPLETED,
      immutable: true,
    },

    referenceId: {
      type: Schema.Types.ObjectId,
      default: null,
      immutable: true,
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
      immutable: true,
    },

    reversedTransaction: {
      type: Schema.Types.ObjectId,
      ref: "Transaction",
      default: null,
      immutable: true,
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
    versionKey: false,
  },
);

transactionSchema.pre("validate", function () {
  const currency = this.amount?.currency;

  if (
    currency &&
    (
      this.balanceBefore?.currency !== currency ||
      this.balanceAfter?.currency !== currency
    )
  ) {
    this.invalidate(
      "balanceAfter",
      "Transaction balance currencies must match the transaction amount.",
    );
  }

  if (
    this.amount &&
    this.balanceBefore &&
    this.balanceAfter
  ) {
    const expectedBalance =
      this.type === TRANSACTION_TYPES.CREDIT
        ? this.balanceBefore.amount + this.amount.amount
        : this.type === TRANSACTION_TYPES.DEBIT
          ? this.balanceBefore.amount - this.amount.amount
          : this.balanceAfter.amount;

    if (
      this.type !== TRANSACTION_TYPES.REVERSAL &&
      expectedBalance !== this.balanceAfter.amount
    ) {
      this.invalidate(
        "balanceAfter",
        "Transaction balance calculation is inconsistent.",
      );
    }

    if (
      this.type === TRANSACTION_TYPES.DEBIT &&
      this.balanceAfter.amount < 0
    ) {
      this.invalidate(
        "balanceAfter",
        "A debit transaction cannot produce a negative balance.",
      );
    }
  }

  if (
    this.type === TRANSACTION_TYPES.REVERSAL &&
    !this.reversedTransaction
  ) {
    this.invalidate(
      "reversedTransaction",
      "A reversal must reference the original transaction.",
    );
  }
});

// A ledger entry must never be modified after creation.
transactionSchema.pre("save", function () {
  if (!this.isNew) {
    throw new Error("Financial transactions cannot be modified.");
  }
});

transactionSchema.pre(
  [
    "updateOne",
    "updateMany",
    "findOneAndUpdate",
    "replaceOne",
    "findOneAndReplace",
    "deleteOne",
    "deleteMany",
    "findOneAndDelete",
  ],
  function () {
    throw new Error(
      "Financial transactions cannot be updated or deleted.",
    );
  },
);

transactionSchema.index(
  { idempotencyKey: 1 },
  { unique: true },
);

transactionSchema.index({
  wallet: 1,
  createdAt: -1,
});

transactionSchema.index({
  user: 1,
  createdAt: -1,
});

transactionSchema.index({
  source: 1,
  referenceId: 1,
});

transactionSchema.index({
  reversedTransaction: 1,
});

const Transaction =
  models.Transaction || model("Transaction", transactionSchema);

export default Transaction;
