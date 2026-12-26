
import mongoose from "mongoose";

export const SERVICE_PROVIDER_PROFILE_VISIBILITY = [
  "public",
  "followers_only",
  "none",
];

export const SERVICE_PROVIDER_CONTACT_VISIBILITY = [
  "public",
  "followers_only",
  "none",
];

const serviceProviderSettingSchema = new mongoose.Schema(
  {
    service_provider_profile_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ServiceProviderProfile",
      required: true,
      immutable: true,
    },

    profile_visibility: {
      type: String,
      enum: SERVICE_PROVIDER_PROFILE_VISIBILITY,
      default: "public",
      required: true,
    },

    contact_visibility: {
      type: String,
      enum: SERVICE_PROVIDER_CONTACT_VISIBILITY,
      default: "public",
      required: true,
    },

    allow_messages: {
      type: Boolean,
      default: true,
      required: true,
    },

    show_services: {
      type: Boolean,
      default: true,
      required: true,
    },
  },
  {
    timestamps: true,
    strict: "throw",
    versionKey: false,
  },
);

// Each ServiceProviderProfile can have only one settings document.
serviceProviderSettingSchema.index(
  { service_provider_profile_id: 1 },
  { unique: true },
);

const ServiceProviderSetting = mongoose.model(
  "ServiceProviderSetting",
  serviceProviderSettingSchema,
);

export default ServiceProviderSetting;
