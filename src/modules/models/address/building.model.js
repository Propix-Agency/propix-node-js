import mongoose from "mongoose";

import {
  localizedNameField,
  localizedTextSchemaPlugin,
} from "../shared/localization/localizedText.schema.js";

const buildingSchema = new mongoose.Schema(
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

    street: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Street",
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

buildingSchema.plugin(localizedTextSchemaPlugin);

buildingSchema.index(
  { street: 1, slug: 1 },
  { unique: true, name: "building_street_slug_unique" },
);

const Building =
  mongoose.models.Building || mongoose.model("Building", buildingSchema);

export default Building;
