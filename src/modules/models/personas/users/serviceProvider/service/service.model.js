
import mongoose from "mongoose";

import {
  SERVICE_PROVIDER_PAYMENT_CURRENCIES,
  SERVICE_PROVIDER_PAYMENT_METHODS,
} from "../serviceProvider.model.js";

export const SERVICE_MODES = [
  "at_customer_location",
  "at_provider_location",
  "remote",
];

export const SERVICE_SCOPE_TYPES = [
  "city",
  "region",
];

const serviceScopeSchema = new mongoose.Schema(
  {
    area_type: {
      type: String,
      enum: SERVICE_SCOPE_TYPES,
      required: true,
    },

    area_id: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      ref: function () {
        return this.area_type === "city" ? "City" : "Region";
      },
    },
  },
  {
    _id: false,
    strict: "throw",
  }
);

const serviceStartingPriceSchema = new mongoose.Schema(
  {
    amount: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: Number.isSafeInteger,
        message: "Price amount must be a safe integer.",
      },
    },

    currency: {
      type: String,
      enum: SERVICE_PROVIDER_PAYMENT_CURRENCIES,
      required: true,
    },
  },
  {
    _id: false,
    strict: "throw",
  }
);

const serviceSchema = new mongoose.Schema(
  {
    service_provider_profile_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ServiceProviderProfile",
      required: true,
      immutable: true,
    },

    service_title: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 120,
    },

    service_category_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ServiceCategory",
      required: true,
    },

    service_classification_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ServiceClassification",
      required: true,
    },

    service_description: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: null,
    },

    service_mode: {
      type: String,
      enum: SERVICE_MODES,
      required: true,
    },

    service_scope: {
      type: [serviceScopeSchema],
      default: [],

      validate: {
        validator: function (areas) {
          if (!Array.isArray(areas)) return false;

          const uniqueAreas = new Set(
            areas.map(
              (area) => `${area.area_type}:${area.area_id}`
            )
          );

          return uniqueAreas.size === areas.length;
        },
        message: "Service scope cannot contain duplicate areas.",
      },
    },

    service_starting_price: {
      type: serviceStartingPriceSchema,
      default: null,
    },

    // Null means inherit the provider's default currency.
    payment_currency: {
      type: String,
      enum: SERVICE_PROVIDER_PAYMENT_CURRENCIES,
      default: null,
    },

    // Null means inherit the provider's default payment methods.
    // An empty array means no payment methods are configured
    // specifically for this service.
    payment_methods: {
      type: [
        {
          type: String,
          enum: SERVICE_PROVIDER_PAYMENT_METHODS,
        },
      ],
      default: null,
    },
  },
  {
    timestamps: true,
    strict: "throw",
    versionKey: false,
  }
);

// Services offered at the customer's location
// must define at least one geographical area.
serviceSchema.pre("validate", function () {
  if (
    this.service_mode === "at_customer_location" &&
    (!this.service_scope || this.service_scope.length === 0)
  ) {
    this.invalidate(
      "service_scope",
      "At least one geographical area is required when the service is provided at the customer's location."
    );
  }
});

// Retrieve a provider's services.
serviceSchema.index({
  service_provider_profile_id: 1,
  createdAt: -1,
});

// Filter services by category and classification.
serviceSchema.index({
  service_category_id: 1,
  service_classification_id: 1,
});

const Service =
  mongoose.models.Service ||
  mongoose.model("Service", serviceSchema);

export default Service;
