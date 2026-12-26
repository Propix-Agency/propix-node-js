
import mongoose from "mongoose";

const followSchema = new mongoose.Schema(
  {
    follower: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },

    following: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },
  },
  {
    timestamps: true,
    strict: "throw",
    versionKey: false,
  }
);

// A user cannot follow themselves.
followSchema.pre("validate", function () {
  if (
    this.follower &&
    this.following &&
    this.follower.equals(this.following)
  ) {
    this.invalidate(
      "following",
      "A user cannot follow themselves.",
      this.following,
      "self_follow",
    );
  }
});

// Prevent duplicate follow relationships.
followSchema.index(
  { follower: 1, following: 1 },
  {
    unique: true,
    name: "unique_follow_relationship",
  }
);

// Support queries that find followers of a specific user.
followSchema.index(
  { following: 1, createdAt: -1 },
  { name: "following_user_lookup" }
);

// Support queries that find users followed by a specific user.
followSchema.index(
  { follower: 1, createdAt: -1 },
  { name: "follower_user_lookup" }
);

const Follow =
  mongoose.models.Follow ||
  mongoose.model("Follow", followSchema);

export default Follow;


/*
القرارات:
- follower: المستخدم الذي يتابع.
- following: المستخدم الذي تتم متابعته.
- يمكن للمستخدم متابعة عدة مستخدمين.
- يمكن للمستخدم أن يمتلك عدة متابعين.
- لا يمكن تكرار المتابعة.
- لا يمكن متابعة الذات.
- حذف سجل المتابعة يلغي العلاقة.
*/
