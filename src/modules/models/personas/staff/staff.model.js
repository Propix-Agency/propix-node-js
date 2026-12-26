import mongoose from "mongoose";

import {
  STAFF_DEPARTMENTS,
  STAFF_EMPLOYMENT_TYPES,
  STAFF_EMPLOYMENT_STATUSES,
} from "./staff.constants.js";

const EMPLOYEE_CODE_MAX_LENGTH = 32;
const TERMINATION_REASON_MAX_LENGTH = 1000;

const localizedJobTitleSchema = new mongoose.Schema(
  {
    ar: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },

    en: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },
  },
  {
    _id: false,
    id: false,
    strict: "throw",
  },
);

const staffSchema = new mongoose.Schema(
  {
    user_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },

    employee_code: {
      type: String,
      required: true,
      immutable: true,
      trim: true,
      uppercase: true,
      minlength: 3,
      maxlength: EMPLOYEE_CODE_MAX_LENGTH,
      match: [
        /^[A-Z0-9][A-Z0-9_-]*$/,
        "Employee code contains invalid characters.",
      ],
    },

    department: {
      type: String,
      required: true,
      enum: {
        values: STAFF_DEPARTMENTS,
        message: "Invalid staff department.",
      },
    },

    job_title: {
      type: localizedJobTitleSchema,
      required: true,
    },

    employment_type: {
      type: String,
      required: true,
      enum: {
        values: STAFF_EMPLOYMENT_TYPES,
        message: "Invalid employment type.",
      },
    },

    employment_status: {
      type: String,
      required: true,
      enum: {
        values: STAFF_EMPLOYMENT_STATUSES,
        message: "Invalid employment status.",
      },
      default: "active",
    },

    hired_at: {
      type: Date,
      required: true,
      validate: {
        validator(value) {
          return value instanceof Date && !Number.isNaN(value.getTime());
        },
        message: "Hiring date must be a valid date.",
      },
    },

    terminated_at: {
      type: Date,
      default: null,
    },

    termination_reason: {
      type: String,
      trim: true,
      maxlength: [
        TERMINATION_REASON_MAX_LENGTH,
        "Termination reason cannot exceed 1000 characters.",
      ],
      default: null,
    },

    reports_to_staff_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "StaffProfile",
      default: null,
      validate: {
        validator(value) {
          if (!value || !this._id) {
            return true;
          }

          return value.toString() !== this._id.toString();
        },
        message: "A staff member cannot report to themselves.",
      },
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

staffSchema.pre("validate", function validateEmploymentDates() {
  if (this.employment_status === "terminated" && !this.terminated_at) {
    this.invalidate(
      "terminated_at",
      "Termination date is required for terminated staff members.",
    );
  }

  if (
    this.terminated_at &&
    this.hired_at &&
    this.terminated_at < this.hired_at
  ) {
    this.invalidate(
      "terminated_at",
      "Termination date cannot be earlier than the hiring date.",
    );
  }
});

// --------------------------------------------------
// Indexes
// --------------------------------------------------

staffSchema.index(
  { user_id: 1 },
  {
    unique: true,
    name: "staff_user_unique",
  },
);

staffSchema.index(
  { employee_code: 1 },
  {
    unique: true,
    name: "staff_employee_code_unique",
  },
);

staffSchema.index(
  { department: 1, employment_status: 1 },
  {
    name: "staff_department_status_lookup",
  },
);

staffSchema.index(
  { reports_to_staff_id: 1 },
  {
    name: "staff_manager_lookup",
  },
);

staffSchema.index(
  { employment_status: 1, hired_at: -1 },
  {
    name: "staff_status_hired_at_lookup",
  },
);

// --------------------------------------------------
// Model
// --------------------------------------------------

const StaffProfile =
  mongoose.models.StaffProfile ?? mongoose.model("StaffProfile", staffSchema);

export { localizedJobTitleSchema, staffSchema };

export default StaffProfile;

/*
Staff Account = Internal Account Only — حساب داخلي مستقل.

أي أن المستخدم الذي يمتلك StaffProfile لا يمكنه امتلاك أي ملف مستخدم عادي، والعكس صحيح.
1. قواعد الفصل بين الحسابات
الملف	هل يمكن جمعه مع StaffProfile؟
OwnerProfile	(ممنوع)
BrokerProfile	(ممنوع)
ServiceProviderProfile	(ممنوع)
StaffProfile	(حساب مستقل)


2. كيف سنفرض هذا القيد؟
لن نعتمد على Mongoose Schema وحده؛ لأن الملفات موجودة في مجموعات Collections منفصلة.

سنفرض القاعدة على مستويين:
1. Service Layer — طبقة الخدمات: عند إنشاء StaffProfile، نتحقق من عدم امتلاك المستخدم أي ملف عادي. وعند إنشاء Owner أو Broker أو Service Provider، نتحقق من أنه ليس موظفًا.
2. Database Integrity — سلامة البيانات: نضع قيودًا وفحوصًا مناسبة لمنع التكرار والتعارض، مع مراعاة المعاملات (Transactions) عند إنشاء الملفات المرتبطة بالحساب.
3. مواصفات StaffProfile التي سنعتمدها
- ارتباط إلزامي وفريد مع User عبر user_id.
- عدم تكرار بيانات المصادقة والبيانات الشخصية العامة.
- عدم تخزين الأدوار والصلاحيات مباشرةً داخل الملف قبل بناء RBAC.
- فصل المعلومات الوظيفية عن إعدادات المستخدم العامة.
- منع الجمع بين الحساب الداخلي والملفات العادية.

ملاحظات تصميمية مهمة
1. Employee Code — الرمز الوظيفي: لا نولّده داخل الـ Model؛ سنولّده في Service Layer بطريقة آمنة من التعارض عند إنشاء الموظف.
2. Staff Hierarchy — التسلسل الإداري: النموذج يمنع الموظف من الإبلاغ عن نفسه مباشرة. أما التأكد من وجود المدير ومنع الدورات الإدارية (Circular Reporting) فسيكون ضمن الخدمة.
3. Employment Lifecycle — دورة التوظيف: لا نحذف الموظف عند إنهاء خدمته؛ نحتفظ بسجله ونغيّر حالته إلى terminated.
4. RBAC Separation — فصل الصلاحيات: لم نضع أي role أو permissions داخل هذا النموذج؛ ستُدار من خلال نماذج RBAC.
5. Account Exclusivity — حصرية الحساب: لا يستطيع هذا النموذج وحده ضمان عدم ارتباط user_id بملف Owner أو Broker أو Service Provider في Collections أخرى. سنعالج هذا في طبقة الخدمات باستراتيجية آمنة، لا بمجرد الاعتماد على unique هنا.
*/
