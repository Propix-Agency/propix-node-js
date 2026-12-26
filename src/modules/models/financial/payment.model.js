/*
عملية الدفع تمثل محاولة تحصيل مبلغ من المستخدم.
قد تكون ناجحة أو فاشلة أو قيد المعالجة، ويمكن أن ترتبط عدة عمليات دفع بفاتورة واحدة.
لماذا نحتاج idempotencyKey؟
لمنع تسجيل عملية الدفع مرتين إذا أرسل التطبيق الطلب نفسه أكثر من مرة،
 أو أعاد مزود الدفع إرسال إشعار بالنتيجة.
*/
import mongoose from "mongoose";

import moneySchema from "./money.schema.js";

import {
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
} from "./financial.constants.js";

const { Schema, model, models } = mongoose;

const paymentSchema = new Schema(
  {
    invoice: {
      type: Schema.Types.ObjectId,
      ref: "Invoice",
      required: true,
      immutable: true,
    },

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

    refundedAmount: {
      type: moneySchema,
      required: true,
      default: function () {
        return {
          amount: 0,
          currency: this.amount?.currency,
        };
      },
    },

    refund: {
      type: Schema.Types.ObjectId,
      ref: "Refund",
      default: null,
    },

    method: {
      type: String,
      required: true,
      enum: Object.values(PAYMENT_METHODS),
    },

    status: {
      type: String,
      required: true,
      enum: Object.values(PAYMENT_STATUSES),
      default: PAYMENT_STATUSES.PENDING,
    },

    provider: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: 80,
      default: null,
    },

    providerTransactionId: {
      type: String,
      trim: true,
      maxlength: 200,
      default: null,
    },

    idempotencyKey: {
      type: String,
      trim: true,
      maxlength: 150,
      required: true,
      immutable: true,
    },

    failureCode: {
      type: String,
      trim: true,
      maxlength: 100,
      default: null,
    },

    failureMessage: {
      type: String,
      trim: true,
      maxlength: 500,
      default: null,
    },

    paidAt: {
      type: Date,
      default: null,
    },

    refundedAt: {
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
  },
);

paymentSchema.pre("validate", function () {
  if (
    this.amount &&
    this.refundedAmount &&
    this.amount.currency !== this.refundedAmount.currency
  ) {
    this.invalidate(
      "refundedAmount",
      "Refund currency must match payment currency.",
    );
  }

  if (
    this.amount &&
    this.refundedAmount &&
    this.refundedAmount.amount > this.amount.amount
  ) {
    this.invalidate(
      "refundedAmount",
      "Refunded amount cannot exceed payment amount.",
    );
  }

  if (
    this.status === PAYMENT_STATUSES.SUCCEEDED &&
    !this.paidAt
  ) {
    this.invalidate(
      "paidAt",
      "Successful payments must have a paid date.",
    );
  }

  if (
    this.status === PAYMENT_STATUSES.FAILED &&
    !this.failureCode &&
    !this.failureMessage
  ) {
    this.invalidate(
      "failureCode",
      "Failed payments should include failure information.",
    );
  }
});

paymentSchema.index(
  { idempotencyKey: 1 },
  { unique: true },
);

paymentSchema.index(
  { refund: 1 },
  {
    unique: true,
    partialFilterExpression: { refund: { $type: "objectId" } },
    name: "payment_refund_unique",
  },
);

paymentSchema.index(
  { provider: 1, providerTransactionId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      providerTransactionId: { $type: "string" },
    },
  },
);

paymentSchema.index({
  invoice: 1,
  status: 1,
  createdAt: -1,
});

paymentSchema.index({
  user: 1,
  createdAt: -1,
});

const Payment =
  models.Payment || model("Payment", paymentSchema);

export default Payment;
