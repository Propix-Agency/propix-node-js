import mongoose from "mongoose";

const { Schema, model, models } = mongoose;

export const OAUTH_PROVIDERS = Object.freeze(["google", "apple"]);

const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// E.164 international phone number format.
const phoneRegex = /^\+[1-9]\d{7,14}$/;

const oauthProviderSchema = new Schema(
  {
    provider: {
      type: String,
      enum: OAUTH_PROVIDERS,
      required: true,
    },

    provider_user_id: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 255,
    },

    linked_at: {
      type: Date,
      default: Date.now,
    },
  },
  {
    _id: false,
    strict: "throw",
  },
);

const userAuthenticationSchema = new Schema(
  {
    user_id: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },

    // Email and password authentication.
    email: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: 254,
      match: emailRegex,
      default: null,
    },

    email_verified_at: {
      type: Date,
      default: null,
    },

    // Phone number in E.164 format.
    phone: {
      type: String,
      trim: true,
      match: phoneRegex,
      maxlength: 16,
      default: null,
    },

    phone_verified_at: {
      type: Date,
      default: null,
    },

    // Argon2 hash only. Never store a plain-text password.
    password_hash: {
      type: String,
      minlength: 20,
      maxlength: 255,
      select: false,
      default: null,
    },

    password_changed_at: {
      type: Date,
      default: null,
    },

    // External authentication providers.
    oauth_providers: {
      type: [oauthProviderSchema],
      default: [],
    },

    // Login security.
    failed_login_attempts: {
      type: Number,
      min: 0,
      default: 0,
      validate: {
        validator: Number.isSafeInteger,
        message: "failed_login_attempts must be a safe integer.",
      },
    },

    locked_until: {
      type: Date,
      default: null,
    },

    last_login_at: {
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

// One authentication document per user.
userAuthenticationSchema.index({ user_id: 1 }, { unique: true });

// Email must be unique when provided.
userAuthenticationSchema.index(
  { email: 1 },
  {
    unique: true,
    partialFilterExpression: {
      email: { $type: "string" },
    },
  },
);

// Phone must be unique when provided.
userAuthenticationSchema.index(
  { phone: 1 },
  {
    unique: true,
    partialFilterExpression: {
      phone: { $type: "string" },
    },
  },
);

// An external provider identity can belong to only one user.
userAuthenticationSchema.index(
  {
    "oauth_providers.provider": 1,
    "oauth_providers.provider_user_id": 1,
  },
  {
    unique: true,
    partialFilterExpression: {
      "oauth_providers.provider_user_id": {
        $type: "string",
      },
    },
  },
);

// Document-level authentication rules.
userAuthenticationSchema.pre("validate", function () {
  const hasEmail = Boolean(this.email);
  const hasPhone = Boolean(this.phone);
  const hasOAuthProvider = this.oauth_providers.length > 0;

  // Every authentication document must have at least one login method.
  if (!hasEmail && !hasPhone && !hasOAuthProvider) {
    this.invalidate("email", "At least one authentication method is required.");
  }

  // A password must be associated with an email or phone identifier.
  if (this.password_hash && !hasEmail && !hasPhone) {
    this.invalidate(
      "password_hash",
      "A password requires an email or phone number.",
    );
  }

  // Do not allow the same OAuth provider to be linked more than once.
  const providers = this.oauth_providers.map((item) => item.provider);

  if (new Set(providers).size !== providers.length) {
    this.invalidate(
      "oauth_providers",
      "Each OAuth provider can only be linked once.",
    );
  }
});

const UserAuthentication =
  models.UserAuthentication ||
  model("UserAuthentication", userAuthenticationSchema);

export default UserAuthentication;

/*
ملاحظات مهمة حول التصميم
- user_id فريد وimmutable، فلا يمكن إنشاء سجل مصادقة ثانٍ للمستخدم نفسه أو تغيير ارتباطه بمستخدم آخر.
- email وphone اختياريان بشكل منفرد، لكن يجب توفير وسيلة مصادقة واحدة على الأقل.
- يمكن إنشاء حساب باستخدام Google أو Apple دون الحاجة إلى كلمة مرور.
- يمكن إضافة Google وApple معاً إلى الحساب نفسه.
- provider_user_id هو المعرّف الذي يعيده مزود المصادقة، وليس البريد الإلكتروني؛ وهذا مهم عند ربط الحسابات.
- صيغة الهاتف المعتمدة هي E.164، مثل +961XXXXXXXX.
- الفهارس الفريدة في MongoDB ضرورية لضمان عدم تكرار الحسابات حتى عند وصول طلبين متزامنين. تعريف الفهرس في Schema وحده لا يعني أنه أُنشئ فعلياً في قاعدة البيانات؛ يجب التأكد من بنائه عند تشغيل قاعدة البيانات.
*/
