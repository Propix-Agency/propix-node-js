import mongoose from "mongoose";

import {
  localizedNameField,
  localizedTextSchemaPlugin,
} from "../shared/localization/localizedText.schema.js";

const countrySchema = new mongoose.Schema(
  {
    name: localizedNameField,

    // ISO 3166-1 alpha-2 country code.
    code: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      minlength: 2,
      maxlength: 2,
      match: /^[A-Z]{2}$/,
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

countrySchema.plugin(localizedTextSchemaPlugin);

countrySchema.index(
  { code: 1 },
  {
    unique: true,
    name: "country_code_unique",
  },
);

const Country =
  mongoose.models.Country || mongoose.model("Country", countrySchema);

export default Country;
