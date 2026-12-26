import mongoose from "mongoose";

const { Schema, model, models } = mongoose;

export const USER_LANGUAGES = Object.freeze(["ar", "en"]);

export const USER_THEMES = Object.freeze(["system", "light", "dark"]);

const notificationChannelsSchema = new Schema(
  {
    push: {
      type: Boolean,
      default: true,
    },

    email: {
      type: Boolean,
      default: false,
    },

    sms: {
      type: Boolean,
      default: false,
    },
  },
  {
    _id: false,
    strict: "throw",
  },
);

const notificationTypesSchema = new Schema(
  {
    messages: {
      type: Boolean,
      default: true,
    },

    property_updates: {
      type: Boolean,
      default: true,
    },

    service_updates: {
      type: Boolean,
      default: true,
    },

    account_updates: {
      type: Boolean,
      default: true,
    },

    promotions: {
      type: Boolean,
      default: false,
    },

    social_updates: {
      type: Boolean,
      default: true,
    },

    system_updates: {
      type: Boolean,
      default: true,
    },
  },
  {
    _id: false,
    strict: "throw",
  },
);

const notificationPreferencesSchema = new Schema(
  {
    enabled: {
      type: Boolean,
      default: true,
    },

    channels: {
      type: notificationChannelsSchema,
      default: () => ({}),
    },

    types: {
      type: notificationTypesSchema,
      default: () => ({}),
    },
  },
  {
    _id: false,
    strict: "throw",
  },
);

const privacyPreferencesSchema = new Schema(
  {
    show_online_status: {
      type: Boolean,
      default: true,
    },

    show_last_active: {
      type: Boolean,
      default: true,
    },
  },
  {
    _id: false,
    strict: "throw",
  },
);

const userSettingSchema = new Schema(
  {
    user_id: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },

    language: {
      type: String,
      enum: USER_LANGUAGES,
      default: "en",
      required: true,
    },

    theme: {
      type: String,
      enum: USER_THEMES,
      default: "system",
      required: true,
    },

    notifications: {
      type: notificationPreferencesSchema,
      default: () => ({}),
    },

    privacy: {
      type: privacyPreferencesSchema,
      default: () => ({}),
    },
  },
  {
    timestamps: true,
    strict: "throw",
    versionKey: false,
  },
);

// Each user can have only one settings document.
userSettingSchema.index({ user_id: 1 }, { unique: true });

const UserSetting =
  models.UserSetting || model("UserSetting", userSettingSchema);

export default UserSetting;

/*
Engineering Notes

1. Embedded Schemas:
   Notification and privacy preferences use embedded schemas
   to keep user settings organized.

2. Default Values:
   Default values are applied automatically when preferences
   are not explicitly provided.

3. Unique Index:
   Each user can have only one settings document.
*/

/*
ملاحظات هندسية
1. Embedded Schemas — المخططات المضمنة

استخدمنا مخططات فرعية لإعدادات الإشعارات والخصوصية، بدلاً من وضع جميع الحقول في المستوى الرئيسي.

هذا يجعل تنظيم البيانات أوضح، ويسهّل إضافة تفضيلات جديدة لاحقاً.

2. Default Values — القيم الافتراضية

عند إنشاء إعدادات مستخدم دون تحديد تفضيلاته، يحصل تلقائياً على إعدادات افتراضية مناسبة.

استخدمنا default: () => ({}) للمخططات المضمنة حتى تُطبّق القيم الافتراضية للحقول الداخلية أيضاً.

3. Unique Index — الفهرس الفريد

الفهرس على user_id يمنع وجود أكثر من سجل إعدادات للمستخدم نفسه في قاعدة البيانات، بعد إنشاء الفهرس فعلياً.
*/
