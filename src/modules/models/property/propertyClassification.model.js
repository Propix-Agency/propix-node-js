
import mongoose from "mongoose";

import {
  localizedNameField,
  localizedDescriptionField,
  localizedTextSchemaPlugin,
} from "../shared/localization/localizedText.schema.js";

const propertyClassificationSchema = new mongoose.Schema(
  {
    category_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "PropertyCategory",
      required: true,
      immutable: true,
    },

    name: localizedNameField,

    slug: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 100,
      match: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    },

    description: localizedDescriptionField,

    is_active: {
      type: Boolean,
      required: true,
      default: true,
    },

    sort_order: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: {
        validator(value) {
          return (
            Number.isSafeInteger(value) &&
            value >= 0
          );
        },
        message: "sort_order must be a non-negative safe integer.",
      },
    },
  },
  {
    timestamps: true,
    strict: "throw",
    versionKey: false,
  },
);

// Protect localized fields and activation from direct query updates.
propertyClassificationSchema.plugin(localizedTextSchemaPlugin);

// Unique slug within each category.
propertyClassificationSchema.index(
  {
    category_id: 1,
    slug: 1,
  },
  {
    unique: true,
  },
);

// Efficient category classification listing and sorting.
propertyClassificationSchema.index({
  category_id: 1,
  is_active: 1,
  sort_order: 1,
});

const PropertyClassification = mongoose.model(
  "PropertyClassification",
  propertyClassificationSchema,
);

export default PropertyClassification;
