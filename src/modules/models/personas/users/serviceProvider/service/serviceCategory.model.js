import mongoose from "mongoose";

import {
  localizedNameField,
  localizedDescriptionField,
  localizedTextSchemaPlugin,
} from "../../../../shared/localization/localizedText.schema.js";

const serviceCategorySchema = new mongoose.Schema(
  {
    name: localizedNameField,

    slug: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      match: [
        /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
        "Slug must contain lowercase English letters, numbers, and hyphens only.",
      ],
      maxlength: 100,
    },

    description: {
      ...localizedDescriptionField,
      default: null,
    },

    is_active: {
      type: Boolean,
      default: true,
      required: true,
    },

    sort_order: {
      type: Number,
      default: 0,
      required: true,
      min: 0,
      validate: {
        validator: Number.isSafeInteger,
        message: "Sort order must be a safe integer.",
      },
    },
  },
  {
    timestamps: true,
    strict: "throw",
    versionKey: false,
  },
);

// Protect localized name and activation status.
serviceCategorySchema.plugin(localizedTextSchemaPlugin);

serviceCategorySchema.index({ slug: 1 }, { unique: true });

serviceCategorySchema.index({
  is_active: 1,
  sort_order: 1,
});

const ServiceCategory =
  mongoose.models.ServiceCategory ||
  mongoose.model("ServiceCategory", serviceCategorySchema);

export default ServiceCategory;
