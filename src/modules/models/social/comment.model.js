
import mongoose from "mongoose";

export const COMMENT_TARGET_TYPES = [
  "Property",
  "Service",
  "Post",
];

const commentSchema = new mongoose.Schema(
  {
    content: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 2000,
    },

    author: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },

    target_type: {
      type: String,
      required: true,
      enum: COMMENT_TARGET_TYPES,
      immutable: true,
    },

    target_id: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      refPath: "target_type",
      immutable: true,
    },

    parentComment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Comment",
      default: null,
      immutable: true,
    },

    isDeleted: {
      type: Boolean,
      default: false,
    },

    deletedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    strict: "throw",
    versionKey: false,
  },
);

// A comment cannot be its own parent.
commentSchema.pre("validate", function () {
  if (
    this.parentComment &&
    this._id &&
    this._id.equals(this.parentComment)
  ) {
    this.invalidate(
      "parentComment",
      "A comment cannot be its own parent.",
      this.parentComment,
      "self_parent_comment",
    );
  }
});

// Validate soft deletion metadata consistency.
commentSchema.pre("validate", function () {
  if (this.isDeleted && !this.deletedAt) {
    this.invalidate(
      "deletedAt",
      "Deleted comments must have a deletion date.",
      this.deletedAt,
      "missing_deletion_date",
    );
  }

  if (!this.isDeleted && this.deletedAt) {
    this.invalidate(
      "deletedAt",
      "Non-deleted comments cannot have a deletion date.",
      this.deletedAt,
      "unexpected_deletion_date",
    );
  }
});

// Retrieve comments belonging to a target.
commentSchema.index(
  {
    target_type: 1,
    target_id: 1,
    createdAt: -1,
  },
  { name: "comment_target_lookup" }
);

// Retrieve comments written by a user.
commentSchema.index(
  { author: 1, createdAt: -1 },
  { name: "comment_author_lookup" }
);

// Retrieve replies belonging to a parent comment.
commentSchema.index(
  { parentComment: 1, createdAt: 1 },
  { name: "comment_replies_lookup" }
);

const Comment =
  mongoose.models.Comment ||
  mongoose.model("Comment", commentSchema);

export default Comment;


/*
وصلنا الآن إلى نموذجي Comment و`Share`. وبما أن share.js فارغ، سنصممه من الصفر، أما comment.js فسنعيد تنظيمه مع الحفاظ على ميزة التعليقات المتداخلة الموجودة في تصميمك.

سأعتمد قراراً مهماً: التعليق والمشاركة يمكن أن يرتبطا بعقار أو خدمة أو منشور، تماماً مثل Like و`Favorite`.

لكن التعليقات تحتاج إلى قواعد إضافية؛ لأننا لا نريد السماح بتعليق تابع لتعليق آخر دون التأكد من أن التعليقين ينتميان إلى الهدف نفسه.
1. Comment Model — نموذج التعليقات
المسار: social/comment.js
القرارات التصميمية
- author: صاحب التعليق.
- target_type و`target_id`: العنصر الذي يستهدفه التعليق.
- parentComment: التعليق الأب، ويكون null إذا كان تعليقاً رئيسياً.
- content: محتوى التعليق، مع إزالة المسافات الزائدة.
- السماح بالردود المتداخلة.
- عدم حذف التعليقات تلقائياً عند حذف تعليق أب؛ لأن ذلك قد يؤدي إلى فقدان سلسلة المحادثة.
- التحقق من أن التعليق الأب ينتمي إلى الهدف نفسه سيكون مسؤولية Service Layer.
(النسخة المقترحة)


لماذا لم أضع Unique Index؟
لأن المستخدم يستطيع كتابة عدة تعليقات على العقار نفسه، وكذلك عدة ردود على التعليق نفسه.

كما أن parentComment لا يحتاج إلى أن يكون فريداً.
مثال على تعليق رئيسي
{
  content: "The property looks great.",
  author: userId,
  target_type: "Property",
  target_id: propertyId,
  parentComment: null
}

مثال على رد
{
  content: "Thank you for your feedback.",
  author: anotherUserId,
  target_type: "Property",
  target_id: propertyId,
  parentComment: commentId
}

ملاحظة مهمة: الـ Schema وحده لا يضمن أن parentComment موجود أو أنه ينتمي إلى العقار نفسه. سننفذ هذا التحقق داخل comment.service.js عند بناء طبقة الخدمات.
*/
