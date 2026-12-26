import mongoose from "mongoose";

import {
  PROPERTY_PURPOSES,
  PROPERTY_AVAILABILITY,
  PROPERTY_BILLING_PERIODS,
} from "./property.constants.js";

import moneySchema from "../financial/money.schema.js";

const { Schema, model } = mongoose;

// -------------------------------------
// Helpers
// الدوال المساعدة
// -------------------------------------

function isPlainObject(value) {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    !(value instanceof Date) &&
    !(value instanceof mongoose.Types.ObjectId)
  );
}

// -------------------------------------
// Pricing Schema
// مخطط التسعير
// -------------------------------------

const pricingSchema = new Schema(
  {
    money: {
      type: moneySchema,
      default: undefined,
    },

    billingPeriod: {
      type: String,
      enum: PROPERTY_BILLING_PERIODS,
      default: undefined,
    },

    negotiable: {
      type: Boolean,
      default: false,
    },
  },
  {
    _id: false,
    id: false,
    strict: "throw",
  },
);

// A price amount must have a currency.
pricingSchema.pre("validate", function () {
  if (this.amount != null && !this.currency) {
    this.invalidate(
      "currency",
      "Currency is required when a price amount is provided.",
    );
  }
});

// -------------------------------------
// Property Purpose Schema
// مخطط غرض الإعلان
// -------------------------------------

const propertyPurposeSchema = new Schema(
  {
    type: {
      type: String,
      required: [true, "Property purpose is required."],
      enum: PROPERTY_PURPOSES,
    },

    pricing: {
      type: pricingSchema,
      default: undefined,
    },

    // Rent-specific fields
    // حقول خاصة بالإيجار

    due: {
      type: Schema.Types.Mixed,
      default: undefined,
    },

    legalContractRequired: {
      type: Boolean,
      default: undefined,
    },

    legalContractDuration: {
      type: String,
      trim: true,
      maxlength: 100,
      default: undefined,
    },
  },
  {
    _id: false,
    strict: "throw",
  },
);

// -------------------------------------
// Property Schema
// مخطط العقار
// -------------------------------------

const propertySchema = new Schema(
  {
    // Basic Information
    // المعلومات الأساسية

    title: {
      type: String,
      required: [true, "Property title is required."],
      trim: true,
      minlength: 3,
      maxlength: 150,
    },

    category_id: {
      type: Schema.Types.ObjectId,
      ref: "PropertyCategory",
      required: [true, "Property category is required."],
    },

    classification_id: {
      type: Schema.Types.ObjectId,
      ref: "PropertyClassification",
      required: [true, "Property classification is required."],
    },

    description: {
      type: String,
      trim: true,
      maxlength: 5000,
      default: "",
    },

    // Availability
    // حالة التوفر

    currentAvailability: {
      type: String,
      enum: PROPERTY_AVAILABILITY,
      default: "available",
      required: true,
    },

    availableFrom: {
      type: Date,
      default: undefined,
    },

    // Geographic Information
    // المعلومات الجغرافية

    address: {
      type: Schema.Types.ObjectId,
      ref: "Address",
      default: undefined,
    },

    // Property Purposes
    // أغراض الإعلان

    purposes: {
      type: [propertyPurposeSchema],
      default: [],
      validate: [
        {
          validator(purposes) {
            return purposes.length <= PROPERTY_PURPOSES.length;
          },
          message: "A property cannot have more purposes than supported.",
        },
        {
          validator(purposes) {
            const types = purposes.map((purpose) => purpose.type);
            return new Set(types).size === types.length;
          },
          message: "A property cannot contain duplicate purposes.",
        },
      ],
    },

    // Specifications
    // مواصفات العقار

    specifications: {
      type: Schema.Types.Mixed,
      default: () => ({}),
      validate: {
        validator: isPlainObject,
        message: "Specifications must be a plain object.",
      },
    },

    // Amenities
    // مرافق العقار

    amenities: {
      type: [
        {
          type: Schema.Types.ObjectId,
          ref: "PropertyAmenity",
        },
      ],
      default: [],
      validate: {
        validator(amenities) {
          const ids = amenities.map((amenityId) => amenityId.toString());

          return new Set(ids).size === ids.length;
        },
        message: "Duplicate property amenities are not allowed.",
      },
    },
  },
  {
    timestamps: true,
    strict: "throw",
    minimize: false,
  },
);

// -------------------------------------
// Document Validation
// التحقق من صحة الوثيقة
// -------------------------------------

propertySchema.pre("validate", function () {
  // Rent-specific fields must only be used with the rent purpose.

  for (const purpose of this.purposes ?? []) {
    if (purpose.type !== "rent") {
      const hasRentFields =
        purpose.due !== undefined ||
        purpose.legalContractRequired !== undefined ||
        purpose.legalContractDuration !== undefined;

      if (hasRentFields) {
        this.invalidate(
          "purposes",
          "Rent-specific fields can only be used with the rent purpose.",
        );

        break;
      }
    }
  }
});

// -------------------------------------
// Indexes
// الفهارس
// -------------------------------------

propertySchema.index({
  category_id: 1,
  classification_id: 1,
  currentAvailability: 1,
});

propertySchema.index({
  address: 1,
});

propertySchema.index({
  "purposes.type": 1,
});

propertySchema.index({
  currentAvailability: 1,
  createdAt: -1,
});

propertySchema.index({
  title: "text",
  description: "text",
});

// -------------------------------------
// Model
// -------------------------------------

const Property = mongoose.models.Property || model("Property", propertySchema);

export default Property;
