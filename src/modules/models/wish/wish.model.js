
import mongoose from "mongoose";

import moneySchema from "../financial/money.schema.js";

const { Schema, model, models } = mongoose;

// -------------------------------------
// Constants
// الثوابت
// -------------------------------------

export const WISH_TYPES = Object.freeze([
  "property",
  "service",
]);

export const WISH_STATUSES = Object.freeze([
  "active",
  "paused",
  "fulfilled",
  "expired",
  "cancelled",
]);

export const WISH_PROPERTY_PURPOSES = Object.freeze([
  "sale",
  "rent",
  "investment",
]);

export const WISH_LOCATION_TYPES = Object.freeze([
  "city",
  "region",
]);

export const WISH_SERVICE_MODES = Object.freeze([
  "at_customer_location",
  "at_provider_location",
  "remote",
]);

// -------------------------------------
// Geographic Location Schema
// مخطط النطاق الجغرافي
// -------------------------------------

const wishLocationSchema = new Schema(
  {
    area_type: {
      type: String,
      enum: WISH_LOCATION_TYPES,
      required: true,
    },

    area_id: {
      type: Schema.Types.ObjectId,
      required: true,
      ref: function () {
        return this.area_type === "city" ? "City" : "Region";
      },
    },
  },
  {
    _id: false,
    strict: "throw",
  },
);

// -------------------------------------
// Budget Schema
// مخطط الميزانية
// -------------------------------------

const wishBudgetSchema = new Schema(
  {
    min: {
      type: moneySchema,
      default: undefined,
    },

    max: {
      type: moneySchema,
      default: undefined,
    },
  },
  {
    _id: false,
    strict: "throw",
  },
);

wishBudgetSchema.pre("validate", function () {
  if (this.min && this.max) {
    if (this.min.currency !== this.max.currency) {
      this.invalidate(
        "max.currency",
        "Budget minimum and maximum must use the same currency.",
      );
    }

    if (this.min.amount > this.max.amount) {
      this.invalidate(
        "max.amount",
        "Budget maximum must be greater than or equal to minimum.",
      );
    }
  }
});

// -------------------------------------
// Wish Schema
// مخطط الطلب
// -------------------------------------

const wishSchema = new Schema(
  {
    // Owner
    // صاحب الطلب

    user_id: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },

    // Basic Information
    // المعلومات الأساسية

    wish_type: {
      type: String,
      enum: WISH_TYPES,
      required: true,
      immutable: true,
    },

    title: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 150,
    },

    description: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: "",
    },

    status: {
      type: String,
      enum: WISH_STATUSES,
      default: "active",
      required: true,
    },

    // Budget
    // الميزانية

    budget: {
      type: wishBudgetSchema,
      default: undefined,
    },

    // Geographic Search Scope
    // نطاق البحث الجغرافي

    location: {
      type: [wishLocationSchema],
      default: [],
      validate: {
        validator(locations) {
          if (!Array.isArray(locations)) return false;

          const uniqueAreas = new Set(
            locations.map((area) => `${area.area_type}:${area.area_id}`),
          );

          return uniqueAreas.size === locations.length;
        },
        message: "Duplicate geographic areas are not allowed.",
      },
    },

    // Property Wish Fields
    // حقول طلب العقار

    category_id: {
      type: Schema.Types.ObjectId,
      ref: function () {
        return this.wish_type === "property"
          ? "PropertyCategory"
          : "ServiceCategory";
      },
      required: true,
    },

    classification_id: {
      type: Schema.Types.ObjectId,
      ref: function () {
        return this.wish_type === "property"
          ? "PropertyClassification"
          : "ServiceClassification";
      },
      required: true,
    },

    purposes: {
      type: [
        {
          type: String,
          enum: WISH_PROPERTY_PURPOSES,
        },
      ],
      default: undefined,
      validate: {
        validator(purposes) {
          if (purposes === undefined) return true;

          return new Set(purposes).size === purposes.length;
        },
        message: "Duplicate property purposes are not allowed.",
      },
    },

    amenities: {
      type: [
        {
          type: Schema.Types.ObjectId,
          ref: "PropertyAmenity",
        },
      ],
      default: undefined,
      validate: {
        validator(amenities) {
          if (amenities === undefined) return true;

          const ids = amenities.map((id) => id.toString());

          return new Set(ids).size === ids.length;
        },
        message: "Duplicate property amenities are not allowed.",
      },
    },

    specifications: {
      type: Schema.Types.Mixed,
      default: undefined,
      validate: {
        validator(value) {
          if (value === undefined) return true;

          if (
            value === null ||
            typeof value !== "object" ||
            Array.isArray(value) ||
            value instanceof Date ||
            value instanceof mongoose.Types.ObjectId
          ) {
            return false;
          }

          const prototype = Object.getPrototypeOf(value);

          return prototype === Object.prototype || prototype === null;
        },
        message: "Specifications must be a plain object.",
      },
    },

    // Service Wish Fields
    // حقول طلب الخدمة

    service_mode: {
      type: String,
      enum: WISH_SERVICE_MODES,
      required: function () {
        return this.wish_type === "service";
      },
      default: undefined,
    },

    // Expiration
    // انتهاء صلاحية الطلب

    expires_at: {
      type: Date,
      required: true,
    },

    renewal_count: {
      type: Number,
      default: 0,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: "Renewal count must be a non-negative integer.",
      },
    },

    renewed_at: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    strict: "throw",
    versionKey: false,
    minimize: false,
  },
);

// -------------------------------------
// Type-specific Validation
// التحقق حسب نوع الطلب
// -------------------------------------

wishSchema.pre("validate", function () {
  const isPropertyWish = this.wish_type === "property";
  const isServiceWish = this.wish_type === "service";

  if (isPropertyWish) {
    if (this.service_mode !== undefined) {
      this.invalidate(
        "service_mode",
        "Service-specific fields cannot be used in a property wish.",
      );
    }
  }

  if (isServiceWish) {
    if (this.purposes !== undefined) {
      this.invalidate(
        "purposes",
        "Property-specific fields cannot be used in a service wish.",
      );
    }

    if (this.amenities !== undefined) {
      this.invalidate(
        "amenities",
        "Property-specific fields cannot be used in a service wish.",
      );
    }

    if (this.specifications !== undefined) {
      this.invalidate(
        "specifications",
        "Property-specific fields cannot be used in a service wish.",
      );
    }

    if (
      this.service_mode === "at_customer_location" ||
      this.service_mode === "at_provider_location"
    ) {
      if (!this.location || this.location.length === 0) {
        this.invalidate(
          "location",
          "At least one geographical area is required for this service mode.",
        );
      }
    }
  }
});

// -------------------------------------
// Indexes
// الفهارس
// -------------------------------------

wishSchema.index({
  user_id: 1,
  status: 1,
  createdAt: -1,
});

wishSchema.index({
  wish_type: 1,
  status: 1,
  createdAt: -1,
});

wishSchema.index({
  expires_at: 1,
});

// -------------------------------------
// Model
// -------------------------------------

const Wish = models.Wish || model("Wish", wishSchema);

export default Wish;
