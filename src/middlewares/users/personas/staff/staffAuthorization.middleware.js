import mongoose from "mongoose";

import { AppError } from "../../../errorHandling/appError.js";

import { PERMISSION_KEY_PATTERN } from "../../../../modules/models/personas/staff/permission.constants.js";

import { getEffectiveStaffPermissions } from "../../../../modules/services/personas/staff/staffPermission.service.js";

// --------------------------------------------------
// Permission Configuration — إعداد الصلاحيات
// --------------------------------------------------

const normalizePermissionKeys = (permissionKeys) => {
  const keys = Array.isArray(permissionKeys)
    ? permissionKeys
    : [permissionKeys];

  if (keys.length === 0) {
    throw new TypeError("At least one permission key must be provided.");
  }

  for (const key of keys) {
    if (typeof key !== "string" || !PERMISSION_KEY_PATTERN.test(key)) {
      throw new TypeError(`Invalid permission key: ${String(key)}`);
    }
  }

  return [...new Set(keys)];
};

// --------------------------------------------------
// Staff Authorization — تفويض الموظفين
// --------------------------------------------------

export const requireStaffPermissions = (
  permissionKeys,
  { resolveStaffId, mode = "all" } = {},
) => {
  const requiredPermissions = normalizePermissionKeys(permissionKeys);

  if (typeof resolveStaffId !== "function") {
    throw new TypeError("resolveStaffId must be a function.");
  }

  if (!["all", "any"].includes(mode)) {
    throw new TypeError('mode must be either "all" or "any".');
  }

  return async (req, res, next) => {
    let authorization;

    try {
      const staffId = await resolveStaffId(req);

      if (!mongoose.isObjectIdOrHexString(staffId)) {
        throw new AppError(
          401,
          "Authenticated staff identity is required.",
          "STAFF_AUTHENTICATION_REQUIRED",
        );
      }

      authorization = await getEffectiveStaffPermissions(staffId);

      if (authorization.is_active !== true) {
        throw new AppError(
          403,
          "This staff account is not active.",
          "STAFF_ACCOUNT_INACTIVE",
        );
      }

      const effectivePermissions = new Set(authorization.permission_keys);

      const isAuthorized =
        mode === "all"
          ? requiredPermissions.every((key) => effectivePermissions.has(key))
          : requiredPermissions.some((key) => effectivePermissions.has(key));

      if (!isAuthorized) {
        throw new AppError(
          403,
          "You do not have permission to perform this action.",
          "STAFF_PERMISSION_DENIED",
          {
            required_permissions: requiredPermissions,
            mode,
          },
        );
      }
    } catch (error) {
      return next(error);
    }

    req.staffAuthorization = authorization;

    return next();
  };
};

// --------------------------------------------------
// Single Permission Helper — صلاحية واحدة
// --------------------------------------------------

export const requireStaffPermission = (permissionKey, options = {}) => {
  return requireStaffPermissions(permissionKey, options);
};
