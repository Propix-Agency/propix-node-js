import mongoose from "mongoose";

import {
  ROLE_KEY_MIN_LENGTH,
  ROLE_KEY_MAX_LENGTH,
  ROLE_KEY_PATTERN,
} from "./role.constants.js";

const roleSchema = new mongoose.Schema(
  {
    role_key: {
      type: String,
      required: true,
      unique: true,
      immutable: true,
      trim: true,
      lowercase: true,
      minlength: ROLE_KEY_MIN_LENGTH,
      maxlength: ROLE_KEY_MAX_LENGTH,
      match: ROLE_KEY_PATTERN,
    },

    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },

    description: {
      type: String,
      default: null,
      trim: true,
      maxlength: 100,
    },

    permission_ids: {
      type: [
        {
          type: mongoose.Schema.Types.ObjectId,
          ref: "Permission",
        },
      ],
      default: [],
      validate: {
        validator: (permissionIds) => {
          return (
            Array.isArray(permissionIds) &&
            new Set(permissionIds.map(String)).size === permissionIds.length
          );
        },
        message: "Duplicate permission IDs are not allowed.",
      },
    },

    is_system: {
      type: Boolean,
      default: false,
      immutable: true,
    },

    is_active: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
    strict: "throw",
    versionKey: false,
  },
);

roleSchema.index(
  { is_active: 1, role_key: 1 },
  { name: "role_active_key_lookup" },
);

roleSchema.index({ permission_ids: 1 }, { name: "role_permission_lookup" });

const Role = mongoose.models.Role ?? mongoose.model("Role", roleSchema);

export { roleSchema };

export default Role;
