import mongoose from "mongoose";
import locationSchema from "./location.model.js";

const addressSchema = new mongoose.Schema(
  {
    country: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Country",
    },

    city: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "City",
    },

    region: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Region",
    },

    street: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Street",
    },

    building: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Building",
    },

    floor: {
      type: String,
      trim: true,
      maxlength: 30,
    },

    additionalDetails: {
      type: String,
      trim: true,
      maxlength: 500,
    },

    location: {
      type: locationSchema,
      default: undefined,
    },
  },
  {
    timestamps: true,
    strict: "throw",
  }
);

// المحافظة على التسلسل الهرمي للعناوين.
addressSchema.pre("validate", function () {
  if (this.city && !this.country) {
    this.invalidate("country", "Country is required when city is provided.");
  }

  if (this.region && !this.city) {
    this.invalidate("city", "City is required when region is provided.");
  }

  if (this.street && !this.region) {
    this.invalidate("region", "Region is required when street is provided.");
  }

  if (this.building && !this.street) {
    this.invalidate("street", "Street is required when building is provided.");
  }
});

// فهرس البحث الجغرافي.
addressSchema.index({ location: "2dsphere" });

// فهرس لتسهيل البحث والتصفية حسب العنوان.
addressSchema.index({
  country: 1,
  city: 1,
  region: 1,
});

const Address =
  mongoose.models.Address ||
  mongoose.model("Address", addressSchema);

export default Address;
