import mongoose from "mongoose";
import { randomUUID } from "node:crypto";

const { Schema, model, models } = mongoose;

// حالات الحساب المتاحة.
export const USER_ACCOUNT_STATUSES = Object.freeze([
  "active",
  "suspended",
  "restricted",
  "deactivated",
]);

const userSchema = new Schema(
  {
    // المعرّف العام الفريد للمستخدم.
    public_id: {
      type: String,
      required: true,
      default: () => randomUUID(),
      immutable: true,
      match: [
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
        "public_id must be a valid UUID v4.",
      ],
    },

    // الاسم الذي يظهر للمستخدمين الآخرين.
    display_name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 80,
    },

    // مرجع صورة الحساب في نظام التخزين الخارجي.
    avatar: {
      type: String,
      trim: true,
      maxlength: 500,
      default: null,
    },

    // نبذة شخصية عامة.
    bio: {
      type: String,
      trim: true,
      maxlength: 500,
      default: null,
    },

    // العنوان الأساسي للمستخدم.
    address: {
      type: Schema.Types.ObjectId,
      ref: "Address",
      default: null,
    },

    // حالة الحساب.
    account_status: {
      type: String,
      enum: USER_ACCOUNT_STATUSES,
      default: "active",
      required: true,
    },

    // آخر نشاط للمستخدم.
    last_active_at: {
      type: Date,
      default: null,
    },

    // تاريخ الحذف الناعم.
    deleted_at: {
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

// فهرس فريد للمعرّف العام.
userSchema.index(
  { public_id: 1 },
  {
    unique: true,
    name: "user_public_id_unique",
  },
);

// فهرس للاستعلام عن الحسابات حسب حالتها.
userSchema.index({
  account_status: 1,
  deleted_at: 1,
});

// فهرس للبحث عن الحسابات النشطة.
userSchema.index({
  deleted_at: 1,
  createdAt: -1,
});

// منع إنشاء نموذج Mongoose مكرر أثناء التطوير.
const User = models.User || model("User", userSchema);

export default User;

/*
شرح القرارات التقنية
أولاً — strict: "throw"

يمنع تمرير حقول غير معرفة في Schema بصمت، ويرمي خطأً عند محاولة استخدامها. هذا مفيد لاكتشاف الأخطاء مبكراً.

ثانياً — timestamps: true

يضيف تلقائياً:
- createdAt: تاريخ إنشاء الحساب.
- updatedAt: تاريخ آخر تحديث.
ثالثاً — versionKey: false

يلغي الحقل الافتراضي __v. لا نحتاجه حالياً، لكن إذا اعتمدنا لاحقاً آلية Optimistic Concurrency في عمليات التحديث المتزامنة، يمكننا إعادة النظر فيه.

رابعاً — avatar

نخزن مرجع الصورة أو رابطها، وليس الصورة نفسها. تخزين الملفات سيكون في خدمة تخزين خارجية.

خامساً — Indexes

أنشأنا فهرسين يخدمان استعلامات الحسابات والحالات والحذف الناعم. لا نضيف فهارس لكل حقل دون حاجة فعلية.
*/
