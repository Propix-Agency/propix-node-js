import mongoose from "mongoose";

import {
  localizedNameField,
  localizedDescriptionField,
  localizedTextSchemaPlugin,
} from "../shared/localization/localizedText.schema.js";

const propertyCategorySchema = new mongoose.Schema(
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

propertyCategorySchema.plugin(localizedTextSchemaPlugin);

propertyCategorySchema.index({ slug: 1 }, { unique: true });

propertyCategorySchema.index({
  is_active: 1,
  sort_order: 1,
});

const PropertyCategory =
  mongoose.models.PropertyCategory ||
  mongoose.model("PropertyCategory", propertyCategorySchema);

export default PropertyCategory;
