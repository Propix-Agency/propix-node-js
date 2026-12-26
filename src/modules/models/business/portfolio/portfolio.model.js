import mongoose from "mongoose";

export const PORTFOLIO_PROFILE_TYPES = [
  "OwnerProfile",
  "BrokerProfile",
  "ServiceProviderProfile",
];

const portfolioSchema = new mongoose.Schema(
  {
    // Profile type that owns this portfolio
    profile_type: {
      type: String,
      enum: PORTFOLIO_PROFILE_TYPES,
      required: true,
      immutable: true,
    },

    // Reference to the owning profile
    profile_id: {
      type: mongoose.Schema.Types.ObjectId,
      refPath: "profile_type",
      required: true,
      immutable: true,
    },

    cover_image: {
      type: String,
      trim: true,
      maxlength: 2048,
      default: null,
    },

    avatar_image: {
      type: String,
      trim: true,
      maxlength: 2048,
      default: null,
    },

    description: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: null,
    },
  },
  {
    timestamps: true,
    strict: "throw",
    versionKey: false,
  },
);

// One portfolio per profile.
portfolioSchema.index(
  {
    profile_type: 1,
    profile_id: 1,
  },
  {
    unique: true,
    name: "portfolio_profile_unique",
  },
);

const Portfolio =
  mongoose.models.Portfolio || mongoose.model("Portfolio", portfolioSchema);

export default Portfolio;



/*
لماذا استخدمنا profile_type وprofile_id معاً؟
لأن profile_id وحده لا يكفي لتمييز نوع الملف الشخصي الذي يشير إليه.


*/
