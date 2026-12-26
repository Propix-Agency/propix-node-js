/*
هذا النموذج ليس مجرد حقل يحتوي على رصيد النقاط، بل هو سجل حركة النقاط (Points Ledger).

كل مستند يمثل عملية مستقلة:
- اكتساب نقاط.
- استخدام نقاط.
- انتهاء صلاحية نقاط.
- عكس عملية سابقة.
- تعديل إداري.
بهذا نستطيع معرفة مصدر كل نقطة، وتتبع تاريخ النقاط دون تخزين سجل متزايد داخل مستند مستخدم واحد.
*/
import mongoose from "mongoose";

import {
  POINTS_TRANSACTION_TYPES,
} from "./financial.constants.js";

const { Schema, model, models } = mongoose;

const pointsSchema = new Schema(
  {
    user: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },

    type: {
      type: String,
      required: true,
      enum: Object.values(POINTS_TRANSACTION_TYPES),
      immutable: true,
    },

    points: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isSafeInteger,
        message: "Points must be a positive safe integer.",
      },
      immutable: true,
    },

    balanceAfter: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: Number.isSafeInteger,
        message: "Points balance must be a safe integer.",
      },
      immutable: true,
    },

    source: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 80,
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

    expiresAt: {
      type: Date,
      default: null,
      immutable: true,
    },

    reversedEntry: {
      type: Schema.Types.ObjectId,
      ref: "Points",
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

pointsSchema.pre("validate", function () {
  if (
    this.type === POINTS_TRANSACTION_TYPES.REVERSAL &&
    !this.reversedEntry
  ) {
    this.invalidate(
      "reversedEntry",
      "A points reversal must reference the original entry.",
    );
  }

  if (
    this.type === POINTS_TRANSACTION_TYPES.SPEND &&
    this.balanceAfter > Number.MAX_SAFE_INTEGER
  ) {
    this.invalidate(
      "balanceAfter",
      "Points balance exceeds the safe integer range.",
    );
  }
});

pointsSchema.pre("save", function () {
  if (!this.isNew) {
    throw new Error("Points ledger entries cannot be modified.");
  }
});

pointsSchema.pre(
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
      "Points ledger entries cannot be updated or deleted.",
    );
  },
);

pointsSchema.index(
  { idempotencyKey: 1 },
  { unique: true },
);

pointsSchema.index({
  user: 1,
  createdAt: -1,
});

pointsSchema.index({
  user: 1,
  expiresAt: 1,
});

pointsSchema.index({
  source: 1,
  referenceId: 1,
});

pointsSchema.index({
  reversedEntry: 1,
});

const Points =
  models.Points || model("Points", pointsSchema);

export default Points;
