/*
الفاتورة تمثل المبلغ الذي يلتزم المستخدم بدفعه مقابل خدمة أو اشتراك أو عملية شراء.

يمكن أن تحتوي على عدة بنود،
وتبقى مستقلة عن عمليات الدفع؛
فقد يدفع المستخدم الفاتورة دفعة واحدة أو على عدة دفعات.

ملاحظات مهمة:
- لا نحسب المبالغ النهائية داخل Schema؛ الحساب سيكون في خدمة الفوترة.
- تحفظ الفاتورة نسخة من تفاصيل القسيمة المستخدمة،
  حتى لا يتغير تاريخ الفاتورة إذا عُدّلت القسيمة لاحقاً.
- إنشاء الفاتورة وتعديل مبالغها واعتمادها
  يجب أن يتم عبر خدمة مالية، وليس بتعديل الحقول مباشرة من Controller.
- Checkout Idempotency يمنع إنشاء فواتير مكررة عند إعادة الطلب.
*/

import mongoose from "mongoose";

import moneySchema from "./money.schema.js";

import { PROPERTY_PURPOSES } from "../property/property.constants.js";

import {
  INVOICE_STATUSES,
  PRICING_TARGETS,
  PRICING_TYPES,
  PRICING_INTERVALS,
  TAX_RATE_TYPES,
  TAX_TYPES,
  TAX_FIXED_AMOUNT_BASES,
  TAX_TARGETS,
} from "./financial.constants.js";

import {
  ENTITLEMENT_AGGREGATION_POLICIES,
  ENTITLEMENT_AGGREGATION_POLICIES_BY_TYPE,
  ENTITLEMENT_VALUE_TYPES,
} from "../subscription/subscription.constants.js";

const { Schema, model, models } = mongoose;

const localizedSnapshotSchema = {
  type: Map,
  of: {
    type: String,
    trim: true,
  },
};

const subscriptionPricingSnapshotSchema = new Schema(
  {
    pricing_id: {
      type: Schema.Types.ObjectId,
      ref: "Pricing",
      required: true,
    },

    code: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },

    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 150,
    },

    target: {
      type: String,
      enum: [PRICING_TARGETS.SUBSCRIPTION_PLAN],
      required: true,
    },

    type: {
      type: String,
      enum: [PRICING_TYPES.FIXED],
      required: true,
    },

    amount: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: Number.isSafeInteger,
        message: "Pricing amount must be a safe integer.",
      },
    },

    currency: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      match: /^[A-Z]{3}$/,
    },

    interval: {
      type: String,
      enum: Object.values(PRICING_INTERVALS),
      required: true,
    },

    duration_days: {
      type: Number,
      default: null,
      min: 1,
      validate: {
        validator(value) {
          return value == null || Number.isSafeInteger(value);
        },
        message: "Duration days must be a positive safe integer or null.",
      },
    },

    free_trial_days: {
      type: Number,
      default: 0,
      min: 0,
      validate: {
        validator: Number.isSafeInteger,
        message: "Free trial days must be a safe integer.",
      },
    },
  },
  {
    _id: false,
    strict: "throw",
  },
);

const subscriptionPlanSnapshotSchema = new Schema(
  {
    plan_id: {
      type: Schema.Types.ObjectId,
      ref: "SubscriptionPlan",
      required: true,
    },

    category_id: {
      type: Schema.Types.ObjectId,
      ref: "SubscriptionCategory",
      required: true,
    },

    name: {
      ...localizedSnapshotSchema,
      required: true,
    },

    description: {
      ...localizedSnapshotSchema,
      default: undefined,
    },

    slug: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 100,
    },

    is_admin_only: {
      type: Boolean,
      required: true,
      immutable: true,
      validate: {
        validator: (value) => value === false,
        message: "Admin-only plans cannot be purchased.",
      },
    },

    pricing_snapshot: {
      type: subscriptionPricingSnapshotSchema,
      required: true,
    },
  },
  {
    _id: false,
    strict: "throw",
  },
);

const subscriptionEntitlementSnapshotSchema = new Schema(
  {
    entitlement_id: {
      type: Schema.Types.ObjectId,
      ref: "Entitlement",
      required: true,
    },

    key: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 100,
      match: /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/,
    },

    name: {
      ...localizedSnapshotSchema,
      required: true,
    },

    description: {
      ...localizedSnapshotSchema,
      default: undefined,
    },

    value_type: {
      type: String,
      enum: Object.values(ENTITLEMENT_VALUE_TYPES),
      required: true,
    },

    aggregation_policy: {
      type: String,
      enum: Object.values(ENTITLEMENT_AGGREGATION_POLICIES),
      required: true,
    },

    unit: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: 40,
      default: null,
    },

    value: {
      type: Schema.Types.Mixed,
      required: true,
      validate: {
        validator(value) {
          if (this.value_type === ENTITLEMENT_VALUE_TYPES.BOOLEAN) {
            return typeof value === "boolean";
          }

          return (
            this.value_type === ENTITLEMENT_VALUE_TYPES.NUMBER &&
            typeof value === "number" &&
            Number.isSafeInteger(value) &&
            value >= 0
          );
        },
        message: "Entitlement value does not match its value type.",
      },
    },
    aggregation_policy: {
      type: String,
      enum: Object.values(ENTITLEMENT_AGGREGATION_POLICIES),
      required: true,
      validate: {
        validator(value) {
          const allowedPolicies =
            ENTITLEMENT_AGGREGATION_POLICIES_BY_TYPE[this.value_type] ?? [];

          return allowedPolicies.includes(value);
        },
        message:
          "Aggregation policy is incompatible with entitlement value type.",
      },
    },
  },
  {
    _id: false,
    strict: "throw",
  },
);

const subscriptionSnapshotSchema = new Schema(
  {
    plan_snapshot: {
      type: subscriptionPlanSnapshotSchema,
      required: true,
    },

    entitlements_snapshot: {
      type: [subscriptionEntitlementSnapshotSchema],
      default: [],
    },
  },
  {
    _id: false,
    strict: "throw",
  },
);

const invoiceItemSchema = new Schema(
  {
    description: {
      type: String,
      required: true,
      trim: true,
      maxlength: 250,
    },

    pricing: {
      type: Schema.Types.ObjectId,
      ref: "Pricing",
      default: null,
    },

    quantity: {
      type: Number,
      required: true,
      min: 1,
      default: 1,
      validate: {
        validator: Number.isSafeInteger,
        message: "Quantity must be a safe integer.",
      },
    },

    unitPrice: {
      type: moneySchema,
      required: true,
    },

    total: {
      type: moneySchema,
      required: true,
    },

    target: {
      type: String,
      enum: Object.values(PRICING_TARGETS),
      default: null,
    },

    referenceId: {
      type: Schema.Types.ObjectId,
      default: null,
    },

    purposeType: {
      type: String,
      enum: PROPERTY_PURPOSES,
      default: null,
    },

    subscriptionSnapshot: {
      type: subscriptionSnapshotSchema,
      default: null,
    },
  },
  {
    _id: true,
    strict: "throw",
  },
);

invoiceItemSchema.pre("validate", function () {
  const isSubscriptionPlan = this.target === PRICING_TARGETS.SUBSCRIPTION_PLAN;

  if (isSubscriptionPlan && !this.subscriptionSnapshot) {
    this.invalidate(
      "subscriptionSnapshot",
      "Subscription invoice items require a subscription snapshot.",
    );

    return;
  }

  if (!isSubscriptionPlan && this.subscriptionSnapshot != null) {
    this.invalidate(
      "subscriptionSnapshot",
      "Only subscription plan invoice items can contain a subscription snapshot.",
    );

    return;
  }

  if (!this.subscriptionSnapshot) {
    return;
  }

  const planSnapshot = this.subscriptionSnapshot.plan_snapshot;

  if (planSnapshot?.is_admin_only !== false) {
    this.invalidate(
      "subscriptionSnapshot.plan_snapshot.is_admin_only",
      "Admin-only subscription plans cannot be purchased.",
    );
  }

  const seenEntitlementIds = new Set();

  for (const entitlement of this.subscriptionSnapshot.entitlements_snapshot ??
    []) {
    const id = String(entitlement.entitlement_id);

    if (seenEntitlementIds.has(id)) {
      this.invalidate(
        "subscriptionSnapshot.entitlements_snapshot",
        "Duplicate entitlement snapshots are not allowed.",
      );

      break;
    }

    seenEntitlementIds.add(id);
  }
});

const couponSnapshotSchema = new Schema(
  {
    code: {
      type: String,
      trim: true,
      uppercase: true,
      maxlength: 40,
    },

    type: {
      type: String,
      enum: ["percentage", "fixed"],
    },

    discountRateBps: {
      type: Number,
      min: 1,
      max: 10000,
    },

    discountAmount: {
      type: moneySchema,
    },
  },
  {
    _id: false,
    strict: "throw",
  },
);

const taxSnapshotSchema = new Schema(
  {
    tax_id: {
      type: Schema.Types.ObjectId,
      ref: "Tax",
      required: true,
    },

    code: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 80,
    },

    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },

    nameAr: {
      type: String,
      trim: true,
      maxlength: 120,
      default: null,
    },

    taxType: {
      type: String,
      required: true,
      enum: Object.values(TAX_TYPES),
    },

    rateType: {
      type: String,
      required: true,
      enum: Object.values(TAX_RATE_TYPES),
    },

    rateBps: {
      type: Number,
      default: null,
      min: 1,
      validate: {
        validator(value) {
          return value == null || Number.isSafeInteger(value);
        },
        message: "Tax rate must be a positive safe integer.",
      },
    },

    fixedAmount: {
      type: moneySchema,
      default: null,
    },

    fixedAmountBasis: {
      type: String,
      enum: Object.values(TAX_FIXED_AMOUNT_BASES),
      default: null,
    },

    applicableTarget: {
      type: String,
      required: true,
      enum: Object.values(TAX_TARGETS),
    },

    taxableAmount: {
      type: moneySchema,
      required: true,
    },

    taxAmount: {
      type: moneySchema,
      required: true,
    },

    jurisdiction: {
      countryCode: {
        type: String,
        trim: true,
        uppercase: true,
        match: /^[A-Z]{2}$/,
      },

      region: {
        type: String,
        trim: true,
        maxlength: 100,
      },

      city: {
        type: String,
        trim: true,
        maxlength: 100,
      },
    },

    priority: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: Number.isSafeInteger,
        message: "Tax priority must be a non-negative safe integer.",
      },
    },
  },
  {
    _id: false,
    strict: "throw",
  },
);

taxSnapshotSchema.pre("validate", function () {
  if (this.rateType === TAX_RATE_TYPES.PERCENTAGE) {
    if (this.rateBps == null) {
      this.invalidate("rateBps", "Tax rate is required for percentage taxes.");
    }

    if (this.fixedAmount != null) {
      this.invalidate(
        "fixedAmount",
        "Fixed amount is not allowed for percentage taxes.",
      );
    }

    if (this.fixedAmountBasis != null) {
      this.invalidate(
        "fixedAmountBasis",
        "Fixed amount basis is not allowed for percentage taxes.",
      );
    }
  }

  if (this.rateType === TAX_RATE_TYPES.FIXED) {
    if (this.fixedAmount == null) {
      this.invalidate(
        "fixedAmount",
        "Fixed amount is required for fixed taxes.",
      );
    }

    if (this.fixedAmountBasis == null) {
      this.invalidate(
        "fixedAmountBasis",
        "Fixed amount basis is required for fixed taxes.",
      );
    }

    if (this.rateBps != null) {
      this.invalidate(
        "rateBps",
        "Percentage rate is not allowed for fixed taxes.",
      );
    }
  }

  if (
    this.taxableAmount?.currency &&
    this.taxAmount?.currency &&
    this.taxableAmount.currency !== this.taxAmount.currency
  ) {
    this.invalidate(
      "taxAmount",
      "Taxable amount and tax amount must use the same currency.",
    );
  }

  if (
    this.fixedAmount?.currency &&
    this.taxableAmount?.currency &&
    this.fixedAmount.currency !== this.taxableAmount.currency
  ) {
    this.invalidate(
      "fixedAmount",
      "Fixed tax amount and taxable amount must use the same currency.",
    );
  }
});

const invoiceSchema = new Schema(
  {
    invoiceNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      immutable: true,
      maxlength: 60,
    },

    // Unique key identifying the original checkout request.
    checkoutIdempotencyKey: {
      type: String,
      trim: true,
      maxlength: 150,
      immutable: true,
      default: null,
    },

    // SHA-256 fingerprint of the normalized checkout request.
    checkoutRequestHash: {
      type: String,
      trim: true,
      minlength: 64,
      maxlength: 64,
      match: /^[a-f0-9]{64}$/i,
      immutable: true,
      default: null,
    },

    user: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },

    items: {
      type: [invoiceItemSchema],
      required: true,
      validate: {
        validator(items) {
          return Array.isArray(items) && items.length > 0;
        },
        message: "An invoice must contain at least one item.",
      },
    },

    currency: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      immutable: true,
      match: /^[A-Z]{3}$/,
    },

    subtotal: {
      type: moneySchema,
      required: true,
    },

    discount: {
      type: moneySchema,
      required: true,
    },

    tax: {
      type: moneySchema,
      required: true,
    },

    total: {
      type: moneySchema,
      required: true,
    },

    amountPaid: {
      type: moneySchema,
      required: true,
    },

    amountDue: {
      type: moneySchema,
      required: true,
    },

    coupon: {
      type: Schema.Types.ObjectId,
      ref: "Coupon",
      default: null,
    },

    couponSnapshot: {
      type: couponSnapshotSchema,
      default: null,
    },

    taxSnapshot: {
      type: [taxSnapshotSchema],
      default: [],
    },

    status: {
      type: String,
      enum: Object.values(INVOICE_STATUSES),
      default: INVOICE_STATUSES.DRAFT,
    },

    issuedAt: {
      type: Date,
      default: null,
    },

    dueDate: {
      type: Date,
      default: null,
    },

    expiresAt: {
      type: Date,
      default: null,
    },

    paidAt: {
      type: Date,
      default: null,
    },

    voidedAt: {
      type: Date,
      default: null,
    },

    notes: {
      type: String,
      trim: true,
      maxlength: 1000,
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

invoiceSchema.pre("validate", function () {
  // Checkout key and fingerprint must always be stored together.
  const hasCheckoutKey =
    typeof this.checkoutIdempotencyKey === "string" &&
    this.checkoutIdempotencyKey.length > 0;

  const hasCheckoutHash =
    typeof this.checkoutRequestHash === "string" &&
    this.checkoutRequestHash.length > 0;

  if (hasCheckoutKey !== hasCheckoutHash) {
    this.invalidate(
      "checkoutRequestHash",
      "Checkout idempotency key and request hash must be provided together.",
    );
  }

  if (hasCheckoutHash && !/^[a-f0-9]{64}$/i.test(this.checkoutRequestHash)) {
    this.invalidate(
      "checkoutRequestHash",
      "Checkout request hash must be a valid SHA-256 hexadecimal string.",
    );
  }

  const fields = [
    "subtotal",
    "discount",
    "tax",
    "total",
    "amountPaid",
    "amountDue",
  ];

  for (const field of fields) {
    const value = this[field];

    if (!value) continue;

    if (value.currency !== this.currency) {
      this.invalidate(
        field,
        "All invoice monetary values must use the invoice currency.",
      );
    }
  }

  for (const item of this.items ?? []) {
    if (
      item.unitPrice?.currency !== this.currency ||
      item.total?.currency !== this.currency
    ) {
      this.invalidate(
        "items",
        "Invoice item currencies must match the invoice currency.",
      );
    }
  }

  for (const [index, tax] of (this.taxSnapshot ?? []).entries()) {
    const monetaryFields = ["taxableAmount", "taxAmount"];

    if (tax.fixedAmount != null) {
      monetaryFields.push("fixedAmount");
    }

    for (const field of monetaryFields) {
      if (tax[field]?.currency !== this.currency) {
        this.invalidate(
          `taxSnapshot.${index}.${field}`,
          "Tax snapshot monetary values must use the invoice currency.",
        );
      }
    }
  }

 if (this.tax?.amount != null) {
   const taxSnapshotTotal = this.taxSnapshot.reduce(
     (total, tax) => total + (tax.taxAmount?.amount ?? 0),
     0,
   );

   if (taxSnapshotTotal !== this.tax.amount) {
     this.invalidate(
       "tax",
       "Invoice tax must equal the sum of tax snapshot amounts.",
     );
   }
 }

  if (
    this.total &&
    this.amountPaid &&
    this.amountPaid.amount > this.total.amount
  ) {
    this.invalidate("amountPaid", "Paid amount cannot exceed invoice total.");
  }

  if (
    this.total &&
    this.amountDue &&
    this.amountPaid &&
    this.amountPaid.amount + this.amountDue.amount !== this.total.amount
  ) {
    this.invalidate(
      "amountDue",
      "Paid amount and due amount must equal invoice total.",
    );
  }

  if (this.dueDate && this.issuedAt && this.dueDate < this.issuedAt) {
    this.invalidate("dueDate", "Due date cannot be earlier than issue date.");
  }

  if (this.expiresAt && this.issuedAt && this.expiresAt <= this.issuedAt) {
    this.invalidate(
      "expiresAt",
      "Expiration date must be later than issue date.",
    );
  }

  if (this.expiresAt && this.dueDate && this.expiresAt < this.dueDate) {
    this.invalidate(
      "expiresAt",
      "Expiration date cannot be earlier than due date.",
    );
  }
});

invoiceSchema.index({ invoiceNumber: 1 }, { unique: true });

invoiceSchema.index({
  user: 1,
  status: 1,
  createdAt: -1,
});

invoiceSchema.index({
  status: 1,
  dueDate: 1,
});

invoiceSchema.index({
  status: 1,
  expiresAt: 1,
});

invoiceSchema.index({
  coupon: 1,
});

// A checkout key can belong to only one invoice.
// Ordinary invoices without a checkout key are not affected.
invoiceSchema.index(
  { checkoutIdempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: {
      checkoutIdempotencyKey: { $type: "string" },
    },
    name: "invoice_checkout_idempotency_unique",
  },
);

const Invoice = models.Invoice || model("Invoice", invoiceSchema);

export default Invoice;
