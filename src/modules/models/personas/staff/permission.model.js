import mongoose from "mongoose";

import {
  PERMISSION_KEY_MIN_LENGTH,
  PERMISSION_KEY_MAX_LENGTH,
  PERMISSION_KEY_PATTERN,
  PERMISSION_NAME_MIN_LENGTH,
  PERMISSION_NAME_MAX_LENGTH,
  PERMISSION_DESCRIPTION_MAX_LENGTH,
} from "./permission.constants.js";

const permissionSchema = new mongoose.Schema(
  {
    permission_key: {
      type: String,
      required: true,
      unique: true,
      immutable: true,
      trim: true,
      lowercase: true,
      minlength: PERMISSION_KEY_MIN_LENGTH,
      maxlength: PERMISSION_KEY_MAX_LENGTH,
      match: PERMISSION_KEY_PATTERN,
    },

    name: {
      type: String,
      required: true,
      trim: true,
      minlength: PERMISSION_NAME_MIN_LENGTH,
      maxlength: PERMISSION_NAME_MAX_LENGTH,
    },

    description: {
      type: String,
      default: null,
      trim: true,
      maxlength: PERMISSION_DESCRIPTION_MAX_LENGTH,
    },

    module: {
      type: String,
      required: true,
      immutable: true,
      trim: true,
      lowercase: true,
      validate: {
        validator: function (module) {
          return (
            typeof this.permission_key === "string" &&
            this.permission_key.split(".")[0] === module
          );
        },
        message:
          "Permission module must match the first segment of permission_key.",
      },
    },

    is_active: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
    strict: "throw",
    versionKey: false,
  },
);

permissionSchema.index(
  { is_active: 1, module: 1, permission_key: 1 },
  { name: "permission_active_module_key_lookup" },
);

permissionSchema.index(
  { module: 1, permission_key: 1 },
  { name: "permission_module_key_lookup" },
);

const Permission =
  mongoose.models.Permission ?? mongoose.model("Permission", permissionSchema);

export { permissionSchema };

export default Permission;



/*
القرارات المعتمدة (Confirmed Decisions)
- الصلاحيات تُعرّف مركزيًا في Backend.
- لكل صلاحية مفتاح فريد وثابت permission_key.
- لا يستطيع المسؤول إنشاء صلاحية جديدة أو تغيير مفتاح صلاحية موجودة.
- يمكنه تفعيل الصلاحية أو تعطيلها.
- يمكنه ربط الصلاحيات بالأدوار المخصصة والنظامية.
- أسماء الصلاحيات وأوصافها تُخزّن بالإنجليزية، والترجمة في Frontend.
2. التصميم المقترح (Proposed Schema)
أقترح اعتماد الحقول التالية:
Field	Type	القيود
permission_key	String	Required, Unique, Immutable
name	String	Required, Trimmed, 2–100
description	String	Optional, Nullable, Max 200
module	String	Required, Immutable
is_active	Boolean	Default: true


module مستخرجًا من permission_key، مثلًا:
permission_key: "properties.create"
module: "properties"

وبذلك لا نسمح بوجود تعارض بين الوحدة ومفتاح الصلاحية.


أمثلة على المفاتيح المقبولة
Permission Key	Module
properties.create	properties
properties.update	properties
users.suspend	users
staff.roles.assign	staff
services.categories.create	services

يسمح النمط بأكثر من مستوى داخل المفتاح، مع بقاء الجزء الأول هو اسم الوحدة.


توضيح القرارات التقنية
- permission_key: مفتاح فريد وثابت، مثل properties.create.
- name: اسم الصلاحية المعروض، ويُخزّن باللغة الإنجليزية.
- description: وصف اختياري.
- module: الوحدة التي تنتمي إليها الصلاحية، ويجب أن تطابق بداية المفتاح.
- is_active: يسمح بتعطيل صلاحية دون حذفها.
- timestamps: يحتفظ بتاريخ الإنشاء والتحديث.
- strict: "throw": يرفض الحقول غير المعرفة.
3. ملاحظة حول التحقق (Validation)
استخدمنا this.permission_key داخل Validator الخاص بـ module، وهذا مناسب للتحقق عند إنشاء المستند أو التحقق منه باستخدام Mongoose Document Validation.

لكن عمليات التحديث المباشرة مثل updateOne() وfindOneAndUpdate() تحتاج إلى عناية خاصة؛ لا ينبغي الاعتماد على هذا التحقق وحده لضمان تطابق الحقلين في جميع مسارات التحديث.


*/
