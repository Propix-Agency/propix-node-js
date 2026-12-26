
import mongoose from "mongoose";

const blockSchema = new mongoose.Schema(
  {
    blocker: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },

    blocked: {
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

// A user cannot block themselves.
blockSchema.pre("validate", function () {
  if (
    this.blocker &&
    this.blocked &&
    this.blocker.equals(this.blocked)
  ) {
    this.invalidate(
      "blocked",
      "A user cannot block themselves.",
      this.blocked,
      "self_block",
    );
  }
});

// Prevent duplicate block relationships.
blockSchema.index(
  { blocker: 1, blocked: 1 },
  {
    unique: true,
    name: "unique_block_relationship",
  }
);

// Support queries that find users who blocked a specific user.
blockSchema.index(
  { blocked: 1, createdAt: -1 },
  { name: "blocked_user_lookup" }
);

const Block =
  mongoose.models.Block ||
  mongoose.model("Block", blockSchema);

export default Block;


/*
القرارات:
- blocker: المستخدم الذي قام بالحظر.
- blocked: المستخدم الذي وقع عليه الحظر.
- لا يمكن تكرار الحظر نفسه.
- لا يمكن للمستخدم حظر نفسه.
- يمكن البحث عن جميع المستخدمين الذين قاموا بحظر مستخدم معين.
- لا نضيف isActive؛ لأن إلغاء الحظر سيكون بحذف سجل العلاقة، وليس بتحويله إلى حالة غير نشطة.
*/
