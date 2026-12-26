
import mongoose from "mongoose";

export const FAVORITE_TARGET_TYPES = [
  "Property",
  "Service",
  "Post",
];

const favoriteSchema = new mongoose.Schema(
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
      enum: FAVORITE_TARGET_TYPES,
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

// Prevent duplicate favorites for the same target.
favoriteSchema.index(
  { user: 1, target_type: 1, target_id: 1 },
  {
    unique: true,
    name: "unique_user_favorite",
  }
);

// Support retrieving users who favorited a target.
favoriteSchema.index(
  { target_type: 1, target_id: 1, createdAt: -1 },
  { name: "favorite_target_lookup" }
);

const Favorite =
  mongoose.models.Favorite ||
  mongoose.model("Favorite", favoriteSchema);

export default Favorite;

/*

*/
