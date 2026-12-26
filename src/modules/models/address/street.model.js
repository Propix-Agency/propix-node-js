import mongoose from "mongoose";

import {
  localizedNameField,
  localizedTextSchemaPlugin,
} from "../shared/localization/localizedText.schema.js";

const streetSchema = new mongoose.Schema(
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

    region: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Region",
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

streetSchema.plugin(localizedTextSchemaPlugin);

streetSchema.index(
  { region: 1, slug: 1 },
  { unique: true, name: "street_region_slug_unique" },
);

const Street = mongoose.models.Street || mongoose.model("Street", streetSchema);

export default Street;
