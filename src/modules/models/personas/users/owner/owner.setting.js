import mongoose from "mongoose";

export const OWNER_PROFILE_VISIBILITY = ["public", "followers_only", "none"];

export const OWNER_CONTACT_VISIBILITY = ["public", "followers_only", "none"];

const ownerSettingSchema = new mongoose.Schema(
  {
    owner_profile_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "OwnerProfile",
      required: true,
      immutable: true,
    },

    profile_visibility: {
      type: String,
      enum: OWNER_PROFILE_VISIBILITY,
      default: "public",
      required: true,
    },

    contact_visibility: {
      type: String,
      enum: OWNER_CONTACT_VISIBILITY,
      default: "public",
      required: true,
    },

    allow_messages: {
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

// Each OwnerProfile can have only one settings document.
ownerSettingSchema.index({ owner_profile_id: 1 }, { unique: true });

const OwnerSetting = mongoose.model("OwnerSetting", ownerSettingSchema);

export default OwnerSetting;
