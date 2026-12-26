
import mongoose from "mongoose";

const REVOCATION_REASON_MAX_LENGTH = 1000;

const roleAssignmentSchema = new mongoose.Schema(
  {
    staff_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "StaffProfile",
      required: true,
      immutable: true,
    },

    role_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Role",
      required: true,
      immutable: true,
    },

    assigned_by_staff_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "StaffProfile",
      default: null,
      immutable: true,
    },

    assigned_at: {
      type: Date,
      required: true,
      default: Date.now,
      immutable: true,
    },

    is_active: {
      type: Boolean,
      default: true,
    },

    revoked_at: {
      type: Date,
      default: null,
    },

    revoked_by_staff_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "StaffProfile",
      default: null,
    },

    revocation_reason: {
      type: String,
      trim: true,
      maxlength: [
        REVOCATION_REASON_MAX_LENGTH,
        "Revocation reason cannot exceed 1000 characters.",
      ],
      default: null,
    },
  },
  {
    timestamps: true,
    strict: "throw",
    versionKey: false,
  },
);

// --------------------------------------------------
// Cross-field validation
// --------------------------------------------------

roleAssignmentSchema.pre("validate", function validateRevocation() {
  const hasRevocationMetadata =
    this.revoked_at != null ||
    this.revoked_by_staff_id != null ||
    this.revocation_reason != null;

  if (this.is_active && hasRevocationMetadata) {
    this.invalidate(
      "revoked_at",
      "An active role assignment cannot contain revocation information.",
    );
  }

  if (!this.is_active && !this.revoked_at) {
    this.invalidate(
      "revoked_at",
      "Revocation date is required for inactive role assignments.",
    );
  }

  if (
    this.revoked_at &&
    this.assigned_at &&
    this.revoked_at < this.assigned_at
  ) {
    this.invalidate(
      "revoked_at",
      "Revocation date cannot be earlier than the assignment date.",
    );
  }
});

// --------------------------------------------------
// Indexes
// --------------------------------------------------

// Only one active assignment for the same staff member and role.
roleAssignmentSchema.index(
  {
    staff_id: 1,
    role_id: 1,
  },
  {
    unique: true,
    partialFilterExpression: {
      is_active: true,
    },
    name: "role_assignment_active_unique",
  },
);

// Retrieve active and historical assignments for a staff member.
roleAssignmentSchema.index(
  {
    staff_id: 1,
    is_active: 1,
    assigned_at: -1,
  },
  {
    name: "role_assignment_staff_history_lookup",
  },
);

// Retrieve assignments associated with a role.
roleAssignmentSchema.index(
  {
    role_id: 1,
    is_active: 1,
  },
  {
    name: "role_assignment_role_lookup",
  },
);

// --------------------------------------------------
// Model
// --------------------------------------------------

const RoleAssignment =
  mongoose.models.RoleAssignment ??
  mongoose.model("RoleAssignment", roleAssignmentSchema);

export { roleAssignmentSchema };

export default RoleAssignment;


/*
1. التصميم المعماري (Architecture)
العلاقة ستكون:
StaffProfile

الموظف

One-to-Many — موظف واحد لديه عدة عمليات إسناد

RoleAssignment

سجل إسناد الدور، مع بيانات التدقيق

Many-to-One — كل سجل يشير إلى دور واحد

Role

الدور


Permission

الصلاحيات المرتبطة بالدور


2. الحقول المقترحة (Schema Fields)
الحقل	الوظيفة
staff_id	الموظف الذي أُسنِد إليه الدور
role_id	الدور الذي أُسنِد
assigned_by_staff_id	الموظف الإداري الذي نفّذ الإسناد
assigned_at	تاريخ الإسناد
is_active	هل الإسناد لا يزال فعالًا؟
revoked_at	تاريخ إلغاء الإسناد
revoked_by_staff_id	الموظف الذي ألغى الإسناد
revocation_reason	سبب إلغاء الإسناد

قرارات مهمة
1. Assignment History — سجل الإسناد: لا نحذف سجل الإسناد عند إلغائه؛ بل نحوله إلى سجل غير فعال.
2. Reassignment — إعادة الإسناد: إذا أُلغي دور ثم أُعيد إلى الموظف نفسه، ننشئ سجلًا جديدًا. وهكذا نحافظ على تاريخ العمليات.
3. Duplicate Prevention — منع التكرار: لا يمكن أن يمتلك الموظف أكثر من إسناد فعال للدور نفسه، لكن يمكن أن توجد سجلات قديمة ملغاة.
4. Audit Information — معلومات التدقيق: نسجل من نفّذ الإسناد ومن ألغاه.
5. Effective Permissions — الصلاحيات الفعلية: لا يكفي أن يكون الإسناد فعالًا؛ يجب أيضًا أن يكون الموظف نشطًا والدور نشطًا، وأن تكون الصلاحية نفسها نشطة.
سأستخدم Partial Unique Index — فهرس فريد جزئي لمنع تكرار الإسناد الفعال فقط، دون منع الاحتفاظ بالسجلات التاريخية.
3. تنفيذ النموذج (Model Implementation)
المسار:

src/modules/models/personas/staff/roleAssignment.model.js

لا نحتاج إلى ملف Constants مستقل حاليًا؛ فالنموذج لا يحتوي على Enums أو قوائم قيم متغيرة تستدعي ذلك.

5. ما الذي لم نضعه في Model؟
هناك قواعد يجب أن تنفذها الخدمة لاحقًا، وليس الـ Schema وحده:
- التأكد من وجود الموظف والدور.
- رفض إسناد دور غير نشط.
- رفض الإسناد لموظف انتهت خدمته.
- التأكد من أن الموظف الذي ينفذ العملية مخوّل لإدارة الأدوار.
- منع إلغاء الإسناد مرتين.
- تسجيل سبب الإلغاء والموظف المنفذ وفق سياسة الخدمة.
ملاحظة: assigned_by_staff_id اختياري لدعم عمليات التهيئة الأولية للنظام (System Bootstrap)، لكن خدمة الإسناد العادية ستطلب هوية الموظف الإداري المنفذ.


*/
