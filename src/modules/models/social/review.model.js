
import mongoose from "mongoose";

const REVIEW_TARGET_TYPES = [
  "User",
  "Property",
  "Service",
  "Post",
];

const REVIEW_STATUSES = [
  "pending",
  "published",
  "hidden",
  "rejected",
];

const reviewSchema = new mongoose.Schema(
  {
    // User who submitted the review.
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },

    // Reviewed resource.
    targetType: {
      type: String,
      enum: REVIEW_TARGET_TYPES,
      required: true,
      immutable: true,
    },

    targetId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      refPath: "targetType",
      immutable: true,
    },

    // Rating from 1 to 5.
    rating: {
      type: Number,
      required: true,
      min: 1,
      max: 5,
      validate: {
        validator: Number.isInteger,
        message: "Rating must be an integer between 1 and 5.",
      },
    },

    // Optional written review.
    content: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: "",
    },

    // Review moderation status.
    status: {
      type: String,
      enum: REVIEW_STATUSES,
      default: "pending",
      required: true,
    },
  },
  {
    timestamps: true,
    strict: "throw",
    versionKey: false,
  }
);

// One review per user for each target.
reviewSchema.index(
  { user: 1, targetType: 1, targetId: 1 },
  {
    unique: true,
    name: "unique_user_target_review",
  }
);

// Retrieve published reviews for a target.
reviewSchema.index(
  { targetType: 1, targetId: 1, status: 1, createdAt: -1 },
  { name: "target_published_reviews" }
);

// Retrieve a user's review history.
reviewSchema.index(
  { user: 1, createdAt: -1 },
  { name: "user_review_history" }
);

// Prevent users from reviewing themselves.
reviewSchema.pre("validate", function () {
  if (
    this.targetType === "User" &&
    this.user &&
    this.targetId &&
    this.user.equals(this.targetId)
  ) {
    this.invalidate(
      "targetId",
      "Users cannot review themselves."
    );
  }
});

const Review =
  mongoose.models.Review ||
  mongoose.model("Review", reviewSchema);

export {
  REVIEW_TARGET_TYPES,
  REVIEW_STATUSES,
};

export default Review;
