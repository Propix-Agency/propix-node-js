import mongoose from "mongoose";

import {
  localizedNameField,
  localizedTextSchemaPlugin,
} from "../shared/localization/localizedText.schema.js";

const citySchema = new mongoose.Schema(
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

    country: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Country",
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

citySchema.plugin(localizedTextSchemaPlugin);

citySchema.index(
  { country: 1, slug: 1 },
  { unique: true, name: "city_country_slug_unique" },
);

const City = mongoose.models.City || mongoose.model("City", citySchema);

export default City;
