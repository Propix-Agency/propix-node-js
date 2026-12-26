import mongoose from "mongoose";

const ownerSchema = new mongoose.Schema(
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
  },
  {
    timestamps: true,
    strict: "throw",
    versionKey: false,
  },
);

// A user can have only one OwnerProfile.
ownerSchema.index({ user_id: 1 }, { unique: true });

const OwnerProfile = mongoose.model("OwnerProfile", ownerSchema);

export default OwnerProfile;
