/*
المحفظة تمثل رصيد المستخدم داخل Propix.
كل محفظة مرتبطة بمستخدم وعملة واحدة.
 إذا كان المستخدم يمتلك أرصدة بعملات مختلفة، فلكل عملة محفظة مستقلة.
توضيح الأرصدة:
- balance: الرصيد الإجمالي.
- heldBalance: المبلغ المحجوز مؤقتاً.
- availableBalance: الرصيد المتاح للاستخدام، ويُحسب من الفرق بينهما.
لن نسمح بتعديل الأرصدة مباشرة من Controllers.
 ستتم جميع التغييرات من خلال الخدمات المالية وبالتزامن مع تسجيل الحركة المقابلة.

*/

import mongoose from "mongoose";

import {
  CURRENCIES,
  WALLET_STATUSES,
} from "./financial.constants.js";

const { Schema, model, models } = mongoose;

const walletSchema = new Schema(
  {
    user: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },

    currency: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      enum: CURRENCIES,
      immutable: true,
    },

    balance: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: {
        validator: Number.isSafeInteger,
        message: "Wallet balance must be a safe integer.",
      },
    },

    heldBalance: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: {
        validator: Number.isSafeInteger,
        message: "Held balance must be a safe integer.",
      },
    },

    status: {
      type: String,
      enum: Object.values(WALLET_STATUSES),
      default: WALLET_STATUSES.ACTIVE,
    },

    lastTransactionAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    strict: "throw",
  },
);

walletSchema.pre("validate", function () {
  if (
    Number.isSafeInteger(this.balance) &&
    Number.isSafeInteger(this.heldBalance) &&
    this.heldBalance > this.balance
  ) {
    this.invalidate(
      "heldBalance",
      "Held balance cannot exceed total wallet balance.",
    );
  }

  if (
    Number.isSafeInteger(this.balance) &&
    Number.isSafeInteger(this.heldBalance) &&
    !Number.isSafeInteger(this.balance - this.heldBalance)
  ) {
    this.invalidate(
      "balance",
      "Available balance must be a safe integer.",
    );
  }
});

walletSchema.virtual("availableBalance").get(function () {
  return this.balance - this.heldBalance;
});

walletSchema.index(
  { user: 1, currency: 1 },
  { unique: true },
);

walletSchema.index({
  user: 1,
  status: 1,
});

const Wallet =
  models.Wallet || model("Wallet", walletSchema);

export default Wallet;
