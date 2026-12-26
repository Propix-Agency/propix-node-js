import mongoose from "mongoose";

export const BROKER_PROFILE_VISIBILITY = ["public", "followers_only", "none"];

export const BROKER_CONTACT_VISIBILITY = ["public", "followers_only", "none"];

const brokerSettingSchema = new mongoose.Schema(
  {
    broker_profile_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "BrokerProfile",
      required: true,
      immutable: true,
    },

    profile_visibility: {
      type: String,
      enum: BROKER_PROFILE_VISIBILITY,
      default: "public",
      required: true,
    },

    contact_visibility: {
      type: String,
      enum: BROKER_CONTACT_VISIBILITY,
      default: "public",
      required: true,
    },

    allow_messages: {
      type: Boolean,
      default: true,
      required: true,
    },

    show_service_areas: {
      type: Boolean,
      default: true,
      required: true,
    },

    show_license_number: {
      type: Boolean,
      default: false,
      required: true,
    },
  },
  {
    timestamps: true,
    strict: "throw",
    versionKey: false,
  },
);

// Each BrokerProfile can have only one settings document.
brokerSettingSchema.index({ broker_profile_id: 1 }, { unique: true });

const BrokerSetting = mongoose.model("BrokerSetting", brokerSettingSchema);

export default BrokerSetting;
