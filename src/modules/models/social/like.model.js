
import mongoose from "mongoose";

export const LIKE_TARGET_TYPES = [
  "Property",
  "Service",
  "Post",
];

const likeSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },

    target_type: {
      type: String,
      required: true,
      enum: LIKE_TARGET_TYPES,
      immutable: true,
    },

    target_id: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      immutable: true,
      refPath: "target_type",
    },
  },
  {
    timestamps: true,
    strict: "throw",
    versionKey: false,
  }
);

// Prevent duplicate likes for the same target.
likeSchema.index(
  { user: 1, target_type: 1, target_id: 1 },
  {
    unique: true,
    name: "unique_user_like",
  }
);

// Support retrieving users who liked a target.
likeSchema.index(
  { target_type: 1, target_id: 1, createdAt: -1 },
  { name: "like_target_lookup" }
);

const Like =
  mongoose.models.Like ||
  mongoose.model("Like", likeSchema);

export default Like;
