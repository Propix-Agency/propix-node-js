import mongoose from "mongoose";

import StaffProfile from "../../../models/personas/staff/staff.model.js";
import RoleAssignment from "../../../models/personas/staff/roleAssignment.model.js";

import { AppError } from "../../../../middlewares/errorHandling/appError.js";

import {
  PERMISSION_KEY_MIN_LENGTH,
  PERMISSION_KEY_MAX_LENGTH,
  PERMISSION_KEY_PATTERN,
} from "../../../models/personas/staff/permission.constants.js";

// --------------------------------------------------
// Input Validation — التحقق من المدخلات
// --------------------------------------------------

const ensureStaffId = (staffId) => {
  if (!mongoose.isObjectIdOrHexString(staffId)) {
    throw new AppError(
      400,
      "A valid staff ID is required.",
      "INVALID_STAFF_ID",
    );
  }

  return staffId;
};

const ensurePermissionKey = (permissionKey) => {
  if (
    typeof permissionKey !== "string" ||
    permissionKey.length < PERMISSION_KEY_MIN_LENGTH ||
    permissionKey.length > PERMISSION_KEY_MAX_LENGTH ||
    !PERMISSION_KEY_PATTERN.test(permissionKey)
  ) {
    throw new AppError(
      400,
      "A valid permission key is required.",
      "INVALID_PERMISSION_KEY",
    );
  }

  return permissionKey;
};

const ensurePermissionKeys = (permissionKeys) => {
  if (!Array.isArray(permissionKeys) || permissionKeys.length === 0) {
    throw new AppError(
      400,
      "At least one permission key is required.",
      "INVALID_PERMISSION_KEYS",
    );
  }

  const normalizedKeys = permissionKeys.map(ensurePermissionKey);

  return [...new Set(normalizedKeys)];
};

// --------------------------------------------------
// Staff Lookup — البحث عن الموظف
// --------------------------------------------------

const findStaff = async (staffId) => {
  const staff = await StaffProfile.findById(ensureStaffId(staffId)).select(
    "_id employment_status",
  );

  if (!staff) {
    throw new AppError(404, "Staff member not found.", "STAFF_NOT_FOUND");
  }

  return staff;
};

// --------------------------------------------------
// Effective Permissions — الصلاحيات الفعلية
// --------------------------------------------------

/**
 * Retrieves all effective permissions for a staff member.
 *
 * A permission is effective only when:
 * - StaffProfile is active.
 * - RoleAssignment is active.
 * - Role is active.
 * - Permission is active.
 *
 * Permissions are always retrieved from the database.
 */
export const getEffectiveStaffPermissions = async (staffId) => {
  const staff = await findStaff(staffId);

  const result = {
    staff_id: String(staff._id),
    staff_status: staff.employment_status,
    is_active: staff.employment_status === "active",
    role_keys: [],
    permission_keys: [],
  };

  // Inactive staff members cannot have effective permissions.
  if (!result.is_active) {
    return result;
  }

  const assignments = await RoleAssignment.find({
    staff_id: staff._id,
    is_active: true,
  }).populate({
    path: "role_id",
    select: "_id role_key is_active permission_ids",
    populate: {
      path: "permission_ids",
      select: "_id permission_key is_active",
    },
  });

  const roleKeys = new Set();
  const permissionKeys = new Set();

  for (const assignment of assignments) {
    const role = assignment.role_id;

    // Defensive check: ignore inactive assignments.
    if (assignment?.is_active !== true) {
      continue;
    }

    // Ignore missing or inactive roles.
    if (!role || role.is_active !== true) {
      continue;
    }

    if (typeof role.role_key === "string") {
      roleKeys.add(role.role_key);
    }

    const permissions = Array.isArray(role.permission_ids)
      ? role.permission_ids
      : [];

    for (const permission of permissions) {
      // Ignore missing or inactive permissions.
      if (!permission || permission.is_active !== true) {
        continue;
      }

      if (
        typeof permission.permission_key === "string" &&
        PERMISSION_KEY_PATTERN.test(permission.permission_key)
      ) {
        permissionKeys.add(permission.permission_key);
      }
    }
  }

  result.role_keys = [...roleKeys].sort();
  result.permission_keys = [...permissionKeys].sort();

  return result;
};

// --------------------------------------------------
// Permission Checks — التحقق من الصلاحيات
// --------------------------------------------------

/**
 * Checks whether a staff member has one specific permission.
 */
export const hasStaffPermission = async (staffId, permissionKey) => {
  const key = ensurePermissionKey(permissionKey);

  const result = await getEffectiveStaffPermissions(staffId);

  return result.permission_keys.includes(key);
};

/**
 * Checks whether a staff member has at least one
 * of the supplied permissions.
 */
export const hasAnyStaffPermission = async (staffId, permissionKeys) => {
  const keys = ensurePermissionKeys(permissionKeys);

  const result = await getEffectiveStaffPermissions(staffId);

  const effectivePermissions = new Set(result.permission_keys);

  return keys.some((key) => effectivePermissions.has(key));
};

/**
 * Checks whether a staff member has all
 * of the supplied permissions.
 */
export const hasAllStaffPermissions = async (staffId, permissionKeys) => {
  const keys = ensurePermissionKeys(permissionKeys);

  const result = await getEffectiveStaffPermissions(staffId);

  const effectivePermissions = new Set(result.permission_keys);

  return keys.every((key) => effectivePermissions.has(key));
};

/*
staffPermission.service.js — خدمة تقييم الصلاحيات
- جلب إسنادات الأدوار الفعّالة للموظف.
- التحقق من نشاط الموظف والدور والصلاحية.
- استخراج الصلاحيات الفعّالة.
- التحقق مما إذا كان الموظف يمتلك صلاحية محددة.
*/
