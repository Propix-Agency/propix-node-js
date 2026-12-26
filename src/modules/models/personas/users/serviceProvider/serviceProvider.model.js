import mongoose from "mongoose";

export const SERVICE_PROVIDER_AVAILABILITY_STATUSES = [
  "available",
  "busy",
  "unavailable",
];

export const SERVICE_PROVIDER_PAYMENT_CURRENCIES = ["USD", "LBP"];

export const SERVICE_PROVIDER_PAYMENT_METHODS = [
  "Cash",
  "Credit Card",
  "Bank Transfer",
  "PayPal",
  "Whish Money",
  "OMT Pay",
  "Other",
];

const serviceProviderSchema = new mongoose.Schema(
  {
    user_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },

    business_name: {
      type: String,
      trim: true,
      maxlength: 120,
      default: null,
    },

    bio: {
      type: String,
      trim: true,
      maxlength: 500,
      default: null,
    },

    languages: {
      type: [
        {
          type: String,
          trim: true,
          lowercase: true,
          maxlength: 10,
        },
      ],
      required: true,
      validate: {
        validator: (languages) =>
          Array.isArray(languages) &&
          languages.length > 0 &&
          languages.every((language) => language.length > 0),
        message: "At least one valid language is required.",
      },
    },

    availability_status: {
      type: String,
      enum: SERVICE_PROVIDER_AVAILABILITY_STATUSES,
      default: "available",
      required: true,
    },

    payment_currency: {
      type: String,
      enum: SERVICE_PROVIDER_PAYMENT_CURRENCIES,
      default: "USD",
      required: true,
    },

    payment_methods: {
      type: [
        {
          type: String,
          enum: SERVICE_PROVIDER_PAYMENT_METHODS,
        },
      ],
      default: [],
    },
  },
  {
    timestamps: true,
    strict: "throw",
    versionKey: false,
  },
);

// Each User can have only one ServiceProviderProfile.
serviceProviderSchema.index({ user_id: 1 }, { unique: true });

const ServiceProviderProfile = mongoose.model(
  "ServiceProviderProfile",
  serviceProviderSchema,
);

export default ServiceProviderProfile;
