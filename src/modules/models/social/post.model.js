import mongoose from "mongoose";

export const POST_VISIBILITIES = ["public", "private", "followers"];

const postSchema = new mongoose.Schema(
  {
    // User who created the post
    user_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },

    // Post text
    content: {
      type: String,
      trim: true,
      maxlength: 3000,
      default: null,
    },

    // Post media
    media: {
      type: [
        {
          _id: false,

          url: {
            type: String,
            required: true,
            trim: true,
            maxlength: 2048,
          },

          alt_text: {
            type: String,
            trim: true,
            maxlength: 200,
            default: null,
          },
        },
      ],
      default: [],
    },

    // Post visibility
    visibility: {
      type: String,
      enum: POST_VISIBILITIES,
      default: "public",
      required: true,
    },
  },
  {
    timestamps: true,
    strict: "throw",
    versionKey: false,
  },
);

// A post must contain text or at least one media item.
postSchema.pre("validate", function () {
  const hasContent =
    typeof this.content === "string" && this.content.trim().length > 0;

  const hasMedia = Array.isArray(this.media) && this.media.length > 0;

  if (!hasContent && !hasMedia) {
    this.invalidate(
      "content",
      "A post must contain text or at least one media item.",
    );
  }
});

// User posts lookup.
postSchema.index({
  user_id: 1,
  createdAt: -1,
});

// Posts feed lookup.
postSchema.index({
  visibility: 1,
  createdAt: -1,
});

const Post = mongoose.models.Post || mongoose.model("Post", postSchema);

export default Post;
