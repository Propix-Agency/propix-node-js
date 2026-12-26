import mongoose from "mongoose";

import {
  localizedNameField,
  localizedTextSchemaPlugin,
} from "../shared/localization/localizedText.schema.js";

const regionSchema = new mongoose.Schema(
  {
    name: localizedNameField,

    slug: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      immutable: true,
      maxlength: 100,
      match: [
        /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
        "Slug must contain lowercase English letters, numbers, and hyphens only.",
      ],
    },

    city: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "City",
      required: true,
      immutable: true,
    },

    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
    strict: "throw",
  },
);

regionSchema.plugin(localizedTextSchemaPlugin);

regionSchema.index(
  { city: 1, slug: 1 },
  { unique: true, name: "region_city_slug_unique" },
);

const Region = mongoose.models.Region || mongoose.model("Region", regionSchema);

export default Region;
