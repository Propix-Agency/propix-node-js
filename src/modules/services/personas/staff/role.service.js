import mongoose from "mongoose";

import Role from "../../../models/personas/staff/role.model.js";
import Permission from "../../../models/personas/staff/permission.model.js";


import {
  AppError,
  NotFound,
} from "../../../../middlewares/errorHandling/appError.js";

const CREATE_FIELDS = ["role_key", "name", "description"];

const UPDATE_FIELDS = ["name", "description"];

const LIST_FILTER_FIELDS = ["role_key", "is_system", "is_active"];

function normalizeId(value) {
  if (value == null || value === "") {
    return null;
  }

  return String(value._id ?? value);
}

function normalizeRoleKey(value) {
  if (typeof value !== "string") {
    return value;
  }

  return value.trim().toLowerCase();
}

function assertValidObjectId(value, field) {
  const id = normalizeId(value);

  if (!id || !mongoose.isValidObjectId(id)) {
    throw new AppError(
      400,
      `A valid ${field} reference is required.`,
      "INVALID_REFERENCE",
      { field },
    );
  }

  return id;
}

function assertObjectData(data, message) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new AppError(400, message, "INVALID_ROLE_DATA");
  }
}

function assertAllowedFields(data, allowedFields) {
  const unknownFields = Object.keys(data).filter(
    (field) => !allowedFields.includes(field),
  );

  if (unknownFields.length > 0) {
    throw new AppError(
      400,
      "The role contains unsupported fields.",
      "INVALID_ROLE_FIELDS",
      { fields: unknownFields },
    );
  }
}

function assertBoolean(value, field) {
  if (typeof value !== "boolean") {
    throw new AppError(
      400,
      `${field} must be a boolean.`,
      "INVALID_ROLE_FILTER",
      { field },
    );
  }
}

function handleDuplicateKeyError(error, roleKey) {
  if (error?.code !== 11000) {
    throw error;
  }

  throw new AppError(
    409,
    "A role with this key already exists.",
    "ROLE_KEY_CONFLICT",
    {
      role_key: normalizeRoleKey(roleKey),
    },
  );
}

async function findRoleById(roleId) {
  const id = assertValidObjectId(roleId, "role");

  const role = await Role.findById(id);

  if (!role) {
    throw NotFound("Role was not found.");
  }

  return role;
}

function assertSystemRoleProtection(role) {
  if (role.is_system) {
    throw new AppError(
      403,
      "System role permissions and status cannot be modified.",
      "SYSTEM_ROLE_PROTECTED",
    );
  }
}

function normalizePermissionIds(permissionIds) {
  if (!Array.isArray(permissionIds)) {
    throw new AppError(
      400,
      "Permission IDs must be provided as an array.",
      "INVALID_PERMISSION_IDS",
    );
  }

  const normalizedIds = permissionIds.map((permissionId) => {
    return assertValidObjectId(permissionId, "permission_id");
  });

  if (new Set(normalizedIds).size !== normalizedIds.length) {
    throw new AppError(
      400,
      "Duplicate permission IDs are not allowed.",
      "DUPLICATE_PERMISSION_IDS",
    );
  }

  return normalizedIds;
}

async function validatePermissions(permissionIds) {
  const ids = normalizePermissionIds(permissionIds);

  if (ids.length === 0) {
    return [];
  }

  const permissions = await Permission.find({
    _id: { $in: ids },
  }).select("_id is_active");

  const foundIds = new Set(
    permissions.map((permission) => String(permission._id)),
  );

  const missingIds = ids.filter((id) => !foundIds.has(id));

  if (missingIds.length > 0) {
    throw new AppError(
      404,
      "One or more permissions were not found.",
      "PERMISSION_NOT_FOUND",
      {
        permission_ids: missingIds,
      },
    );
  }

  const inactiveIds = permissions
    .filter((permission) => !permission.is_active)
    .map((permission) => String(permission._id));

  if (inactiveIds.length > 0) {
    throw new AppError(
      400,
      "Inactive permissions cannot be assigned to a role.",
      "PERMISSION_INACTIVE",
      {
        permission_ids: inactiveIds,
      },
    );
  }

  return ids;
}

/**
 * Creates a custom role.
 *
 * System roles must be created through a trusted system
 * initialization process, not through this function.
 */
export async function createRole(data = {}) {
  assertObjectData(data, "Role data must be an object.");

  assertAllowedFields(data, CREATE_FIELDS);

  const roleKey = normalizeRoleKey(data.role_key);

  const role = new Role({
    ...data,
    role_key: roleKey,
    is_system: false,
  });

  try {
    return await role.save();
  } catch (error) {
    handleDuplicateKeyError(error, roleKey);
  }
}

/**
 * Retrieves a role by its ID.
 */
export async function getRoleById(roleId) {
  return findRoleById(roleId);
}

/**
 * Retrieves a role by its unique key.
 */
export async function getRoleByKey(roleKey) {
  const normalizedKey = normalizeRoleKey(roleKey);

  if (typeof normalizedKey !== "string" || !normalizedKey) {
    throw new AppError(
      400,
      "A valid role key is required.",
      "INVALID_ROLE_KEY",
    );
  }

  const role = await Role.findOne({
    role_key: normalizedKey,
  });

  if (!role) {
    throw NotFound("Role was not found.");
  }

  return role;
}

/**
 * Retrieves roles using supported filters.
 *
 * By default, both active and inactive roles are returned.
 */
export async function listRoles(filters = {}) {
  assertObjectData(filters, "Role filters must be an object.");

  assertAllowedFields(filters, LIST_FILTER_FIELDS);

  const query = {};

  if (filters.role_key !== undefined) {
    const roleKey = normalizeRoleKey(filters.role_key);

    if (typeof roleKey !== "string" || !roleKey) {
      throw new AppError(
        400,
        "A valid role key is required.",
        "INVALID_ROLE_KEY",
      );
    }

    query.role_key = roleKey;
  }

  if (filters.is_system !== undefined) {
    assertBoolean(filters.is_system, "is_system");
    query.is_system = filters.is_system;
  }

  if (filters.is_active !== undefined) {
    assertBoolean(filters.is_active, "is_active");
    query.is_active = filters.is_active;
  }

  return Role.find(query).sort({
    role_key: 1,
  });
}

/**
 * Updates the editable information of an existing role.
 *
 * role_key, is_system, permission_ids and is_active
 * cannot be changed through this function.
 */
export async function updateRole(roleId, updates = {}) {
  const id = assertValidObjectId(roleId, "role");

  assertObjectData(updates, "Role updates must be an object.");

  assertAllowedFields(updates, UPDATE_FIELDS);

  const role = await Role.findById(id);

  if (!role) {
    throw NotFound("Role was not found.");
  }

  role.set(updates);

  return role.save();
}

/**
 * Replaces all permissions assigned to a role.
 *
 * The supplied permission IDs represent the complete
 * final permission set.
 *
 * An empty array removes all assigned permissions.
 */
export async function setRolePermissions(roleId, permissionIds = []) {
  const id = assertValidObjectId(roleId, "role");

  const role = await Role.findById(id);

  if (!role) {
    throw NotFound("Role was not found.");
  }

  assertSystemRoleProtection(role);

  const validatedPermissionIds = await validatePermissions(permissionIds);

  role.set({
    permission_ids: validatedPermissionIds,
  });

  return role.save();
}

/**
 * Changes the active status of a role.
 */
export async function setRoleActiveStatus(roleId, isActive) {
  const id = assertValidObjectId(roleId, "role");

  assertBoolean(isActive, "is_active");

  const role = await Role.findById(id);

  if (!role) {
    throw NotFound("Role was not found.");
  }

  assertSystemRoleProtection(role);

  role.set({
    is_active: isActive,
  });

  return role.save();
}

export default {
  createRole,
  getRoleById,
  getRoleByKey,
  listRoles,
  updateRole,
  setRolePermissions,
  setRoleActiveStatus,
};

/*
مسؤوليات الخدمة (Service Responsibilities)
أقترح تقسيم الخدمة إلى ست عمليات أساسية:
العملية	المسؤولية
createRole	إنشاء دور مخصص
getRoleById	جلب دور باستخدام معرّفه
getRoleByKey	جلب دور باستخدام role_key
listRoles	جلب الأدوار مع الفلاتر
updateRole	تعديل الاسم والوصف
setRolePermissions	تحديد الصلاحيات المرتبطة بالدور

وسنضيف عملية مستقلة:

setRoleActiveStatus — تفعيل الدور أو تعطيله.
3. القواعد المعمارية (Business Rules)
هذه القواعد مهمة حتى لا نسمح للخدمة بتجاوز القرارات التي اعتمدناها في النماذج.
A. إنشاء الأدوار (Create Role)
- يسمح بإنشاء أدوار مخصصة.
- لا يسمح بتكرار role_key.
- لا يسمح للمسؤول بتحديد is_system.
- الأدوار النظامية مثل admin وmoderator وsupport تُنشأ بواسطة عملية تهيئة النظام (System Bootstrap)، وليس من خلال إنشاء الأدوار المخصصة.
- role_key لا يتغير بعد الإنشاء.
B. تعديل الأدوار (Update Role)
يسمح بتعديل:
- name
- description
ولا يسمح بتعديل:
- role_key
- is_system
- permission_ids من خلال عملية التعديل العامة.
فربط الصلاحيات سيكون عملية مستقلة.
C. إدارة الصلاحيات (Permission Management)
ستكون لدينا عملية:

setRolePermissions(roleId, permissionIds)

مسؤوليتها:
1. التأكد من وجود الدور.
2. التحقق من صحة جميع معرّفات الصلاحيات.
3. التأكد من وجود جميع الصلاحيات المطلوبة.
4. رفض الصلاحيات المعطّلة is_active: false.
5. منع تكرار معرّفات الصلاحيات.
6. استبدال مجموعة الصلاحيات الحالية بالمجموعة الجديدة بصورة متكاملة.
اخترت عملية الاستبدال بدلًا من توزيع عمليات الإضافة والإزالة على عدة دوال؛ لأنها تمنحنا طريقة واضحة لإدارة مجموعة الصلاحيات كاملة.
D. تفعيل وتعطيل الأدوار
سنفصل هذه العملية عن updateRole:
setRoleActiveStatus(roleId, isActive)


وبذلك يمكننا التحكم بحالة الدور دون السماح بتغيير حقول أخرى بالخطأ.
E. الحذف (Deletion Policy)
أقترح عدم توفير deleteRole في الوقت الحالي.

بدل الحذف الفعلي، نستخدم is_active لتعطيل الدور والاحتفاظ بسجله وعلاقاته.

وهذا مهم خصوصًا لأن الموظف يمكن أن يمتلك عدة أدوار، ولأننا لم ننتهِ بعد من تصميم RoleAssignment الذي سيربط الموظفين بالأدوار.
4. قواعد التعامل مع الأخطاء (Error Handling)
سنستخدم AppError وNotFound الموجودين في المشروع، مع رسائل وأكواد واضحة، مثل:
الحالة	HTTP Status	Error Code
الدور غير موجود	404	ROLE_NOT_FOUND
مفتاح الدور مكرر	409	ROLE_KEY_CONFLICT
صلاحية غير موجودة	404	PERMISSION_NOT_FOUND
صلاحية معطّلة	400	PERMISSION_INACTIVE
معرّف غير صالح	400	INVALID_ID
بيانات غير صالحة	400	VALIDATION_ERROR

وسنتعامل مع أخطاء MongoDB وMongoose دون إخفاء الأخطاء غير المتوقعة.
5. خطة التنفيذ والاختبارات
سننفذ العمل على أربع مراحل:
1. تصميم Role Service

   تثبيت مسؤوليات الدوال وقواعد العمل.
2. إنشاء role.service.js

   كتابة الخدمة كاملة باستخدام ES Modules.
3. إنشاء role.service.test.js

   اختبار كل عملية وحالات النجاح والفشل.
4. مراجعة النتائج

   معالجة الإخفاقات حتى تنجح جميع الاختبارات.

   نعتمد إذن Full Replacement — الاستبدال الكامل في setRolePermissions.

هذا يعني أن القائمة المرسلة تمثل مجموعة الصلاحيات النهائية للدور، وليس مجرد صلاحيات نريد إضافتها. وإذا أرسلنا مصفوفة فارغة [] فستُزال جميع الصلاحيات المرتبطة بالدور.

هناك أيضًا ضمانان سنلتزم بهما:
- التحقق من جميع الصلاحيات قبل تعديل الدور، حتى لا يحدث تحديث جزئي.
- رفض القائمة إذا احتوت على معرّف مكرر أو معرّف غير صالح أو صلاحية غير موجودة أو معطّلة.
المرحلة الأولى: تثبيت تصميم role.service.js
قبل كتابة الملف، سنعتمد واجهة الخدمة التالية:
Function	الوظيفة
createRole(data)	إنشاء دور مخصص
getRoleById(roleId)	جلب دور بالمعرّف
getRoleByKey(roleKey)	جلب دور بالمفتاح
listRoles(filters)	جلب الأدوار مع الفلاتر
updateRole(roleId, data)	تعديل الاسم والوصف
setRolePermissions(roleId, permissionIds)	استبدال صلاحيات الدور بالكامل
setRoleActiveStatus(roleId, isActive)	تفعيل الدور أو تعطيله

قواعد مهمة سنطبقها
1. لا يمكن إنشاء دور نظامي عبر createRole؛ الأدوار النظامية تُنشأ من خلال تهيئة النظام.
2. لا يمكن تعديل role_key أو is_system.
3. لا يمكن تعديل permission_ids من خلال updateRole.
4. لا تُربط صلاحية غير موجودة أو معطّلة بدور.
5. لا يُحذف الدور فعليًا؛ نستخدم is_active.
6. نستخدم MongoDB Transaction عند استبدال الصلاحيات لضمان سلامة العملية إذا احتاج تنفيذها إلى أكثر من عملية قاعدة بيانات.

ملاحظات تصميمية مهمة
1. System Roles

الدالة createRole لا تسمح بتمرير is_system، وتعيّنه داخليًا إلى false. لذلك لن يتمكن الاستخدام العادي للخدمة من إنشاء دور نظامي أو انتحال صفة أحد الأدوار الأساسية.

2. Permission Validation — التحقق من الصلاحيات

قبل إسناد الصلاحيات إلى الدور، تتحقق الخدمة من:
- صحة جميع المعرفات.
- عدم تكرار أي معرف.
- وجود جميع الصلاحيات في قاعدة البيانات.
- أن جميع الصلاحيات نشطة.



*/
