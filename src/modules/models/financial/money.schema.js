// هذا الملف يوفر Embedded Schema موحداً للمبالغ المالية.
// بدلاً من تكرار حقول amount وcurrency في كل نموذج، نستخدم بنية موحدة.
// يمثل 5 دولارات، وليس 500 دولار.
// سنعتمد الوحدات الصغرى وفق دقة العملة. الدولار يُخزن بالسنت، أما الليرة اللبنانية فتُخزن بوحدتها المعتمدة دون افتراض وجود أجزاء نقدية مستخدمة.


import mongoose from "mongoose";

import { CURRENCIES } from "./financial.constants.js";

const { Schema } = mongoose;

const moneySchema = new Schema(
  {
    amount: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: Number.isSafeInteger,
        message: "Money amount must be a safe integer.",
      },
    },

    currency: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      enum: CURRENCIES,
    },
  },
  {
    _id: false,
    id: false,
    strict: "throw",
  },
);

export default moneySchema;
