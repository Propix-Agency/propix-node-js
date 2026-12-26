import mongoose from "mongoose";

import Role from "../../../models/personas/staff/role.model.js";
import RoleAssignment from "../../../models/personas/staff/roleAssignment.model.js";
import StaffProfile from "../../../models/personas/staff/staff.model.js";

import { AppError } from "../../../../middlewares/errorHandling/appError.js";

const MAX_PAGE_SIZE = 100;
const DEFAULT_PAGE_SIZE = 20;
const REVOCATION_REASON_MAX_LENGTH = 1000;

const STAFF_POPULATE_FIELDS =
  "employee_code department job_title employment_status";

const ROLE_POPULATE_FIELDS =
  "role_key name description permission_ids is_system is_active";

// --------------------------------------------------
// Input Validation — التحقق من المدخلات
// --------------------------------------------------

const ensureObjectInput = (value, fieldName) => {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new AppError(400, `${fieldName} must be an object.`, "INVALID_INPUT");
  }

  return value;
};

const ensureObjectId = (value, fieldName) => {
  if (!mongoose.isObjectIdOrHexString(value)) {
    throw new AppError(
      400,
      `${fieldName} must be a valid ObjectId.`,
      "INVALID_OBJECT_ID",
    );
  }

  return value;
};

const ensurePositiveInteger = (value, fieldName, defaultValue) => {
  if (value === undefined) {
    return defaultValue;
  }

  if (!Number.isSafeInteger(value) || value < 1) {
    throw new AppError(
      400,
      `${fieldName} must be a positive safe integer.`,
      "INVALID_PAGINATION",
    );
  }

  return value;
};

const ensureIncludeInactive = (value) => {
  if (typeof value !== "boolean") {
    throw new AppError(
      400,
      "includeInactive must be a Boolean.",
      "INVALID_FILTER",
    );
  }

  return value;
};

// --------------------------------------------------
// Resource Validation — التحقق من الموارد
// --------------------------------------------------

const getActiveStaff = async (staffId, fieldName = "staff_id") => {
  const staff = await StaffProfile.findById(ensureObjectId(staffId, fieldName));

  if (!staff) {
    throw new AppError(404, "Staff member not found.", "STAFF_NOT_FOUND");
  }

  if (staff.employment_status !== "active") {
    throw new AppError(409, "Staff member is not active.", "STAFF_NOT_ACTIVE");
  }

  return staff;
};

const getExistingRole = async (roleId, { requireActive = false } = {}) => {
  const role = await Role.findById(ensureObjectId(roleId, "role_id"));

  if (!role) {
    throw new AppError(404, "Role not found.", "ROLE_NOT_FOUND");
  }

  if (requireActive && !role.is_active) {
    throw new AppError(409, "Role is not active.", "ROLE_NOT_ACTIVE");
  }

  return role;
};

const getExistingAssignment = async (assignmentId) => {
  const assignment = await RoleAssignment.findById(
    ensureObjectId(assignmentId, "role_assignment_id"),
  );

  if (!assignment) {
    throw new AppError(
      404,
      "Role assignment not found.",
      "ROLE_ASSIGNMENT_NOT_FOUND",
    );
  }

  return assignment;
};

// --------------------------------------------------
// Duplicate Handling — معالجة التكرار
// --------------------------------------------------

const handleDuplicateAssignmentError = (error) => {
  if (error?.code === 11000) {
    throw new AppError(
      409,
      "This role is already assigned to this staff member.",
      "ROLE_ALREADY_ASSIGNED",
    );
  }

  throw error;
};

// --------------------------------------------------
// Assign Role — إسناد دور
// --------------------------------------------------

/**
 * Assign an active role to an active staff member.
 *
 * assigned_by_staff_id:
 * - ObjectId: An active staff member performed the assignment.
 * - null / undefined: A trusted system operation performed it.
 *
 * Authorization must be enforced by the calling middleware.
 */
export const assignRole = async (data = {}) => {
  ensureObjectInput(data, "Assignment data");

  const { staff_id, role_id, assigned_by_staff_id } = data;

  const staff = await getActiveStaff(staff_id);

  const role = await getExistingRole(role_id, {
    requireActive: true,
  });

  let assigningStaffId = null;

  if (assigned_by_staff_id != null) {
    const assigningStaff = await getActiveStaff(
      assigned_by_staff_id,
      "assigned_by_staff_id",
    );

    assigningStaffId = assigningStaff._id;
  }

  const existingAssignment = await RoleAssignment.findOne({
    staff_id: staff._id,
    role_id: role._id,
    is_active: true,
  });

  if (existingAssignment) {
    throw new AppError(
      409,
      "This role is already assigned to this staff member.",
      "ROLE_ALREADY_ASSIGNED",
    );
  }

  try {
    return await RoleAssignment.create({
      staff_id: staff._id,
      role_id: role._id,
      assigned_by_staff_id: assigningStaffId,
    });
  } catch (error) {
    handleDuplicateAssignmentError(error);
  }
};

// --------------------------------------------------
// Revoke Role — سحب دور
// --------------------------------------------------

/**
 * Revoke an active role assignment.
 *
 * The historical assignment record is preserved.
 * Authorization must be enforced by the calling middleware.
 */

const performRoleRevocation = async ({
  role_assignment_id,
  revoked_by_staff_id = null,
  revocation_reason = null,
}) => {
  const assignmentId = ensureObjectId(role_assignment_id, "role_assignment_id");

  if (revocation_reason !== null && typeof revocation_reason !== "string") {
    throw new AppError(
      400,
      "Revocation reason must be a string or null.",
      "INVALID_REVOCATION_REASON",
    );
  }

  const normalizedReason =
    typeof revocation_reason === "string"
      ? revocation_reason.trim() || null
      : null;

  if (
    normalizedReason &&
    normalizedReason.length > REVOCATION_REASON_MAX_LENGTH
  ) {
    throw new AppError(
      400,
      "Revocation reason cannot exceed 1000 characters.",
      "INVALID_REVOCATION_REASON",
    );
  }

  const assignment = await getExistingAssignment(assignmentId);

  if (!assignment.is_active) {
    throw new AppError(
      409,
      "This role assignment has already been revoked.",
      "ROLE_ASSIGNMENT_ALREADY_REVOKED",
    );
  }

  const revokedAt = new Date();

  if (revokedAt < assignment.assigned_at) {
    throw new AppError(
      409,
      "Revocation date cannot be earlier than the assignment date.",
      "INVALID_REVOCATION_DATE",
    );
  }

  const revokedAssignment = await RoleAssignment.findOneAndUpdate(
    {
      _id: assignment._id,
      is_active: true,
      assigned_at: {
        $lte: revokedAt,
      },
    },
    {
      $set: {
        is_active: false,
        revoked_at: revokedAt,
        revoked_by_staff_id,
        revocation_reason: normalizedReason,
      },
    },
    {
      returnDocument: "after",
      runValidators: true,
    },
  );

  if (!revokedAssignment) {
    const latestAssignment = await RoleAssignment.findById(assignment._id);

    if (!latestAssignment) {
      throw new AppError(
        404,
        "Role assignment not found.",
        "ROLE_ASSIGNMENT_NOT_FOUND",
      );
    }

    if (!latestAssignment.is_active) {
      throw new AppError(
        409,
        "This role assignment has already been revoked.",
        "ROLE_ASSIGNMENT_ALREADY_REVOKED",
      );
    }

    throw new AppError(
      409,
      "Unable to revoke this role assignment.",
      "ROLE_ASSIGNMENT_REVOCATION_CONFLICT",
    );
  }

  return revokedAssignment;
};

// --------------------------------------------------
// Employee Revocation
// --------------------------------------------------

export const revokeRole = async (data = {}) => {
  ensureObjectInput(data, "Revocation data");

  const { revoked_by_staff_id } = data;

  const revokingStaff = await getActiveStaff(
    revoked_by_staff_id,
    "revoked_by_staff_id",
  );

  return performRoleRevocation({
    ...data,
    revoked_by_staff_id: revokingStaff._id,
  });
};

// --------------------------------------------------
// Trusted System Revocation
// --------------------------------------------------

export const revokeRoleBySystem = async (data = {}) => {
  ensureObjectInput(data, "System revocation data");

  return performRoleRevocation({
    ...data,
    revoked_by_staff_id: null,
  });
};

// --------------------------------------------------
// Get Staff Roles — جلب أدوار الموظف
// --------------------------------------------------

/**
 * Get role assignments belonging to a staff member.
 *
 * By default, only active assignments are returned.
 * Set includeInactive to true to include historical assignments.
 *
 * Historical records remain accessible even if the staff member
 * is no longer active.
 */
export const getStaffRoles = async (staff_id, options = {}) => {
  ensureObjectInput(options, "Options");

  const { includeInactive = false } = options;

  const shouldIncludeInactive = ensureIncludeInactive(includeInactive);

  const staff = await StaffProfile.findById(
    ensureObjectId(staff_id, "staff_id"),
  );

  if (!staff) {
    throw new AppError(404, "Staff member not found.", "STAFF_NOT_FOUND");
  }

  const filter = {
    staff_id: staff._id,
  };

  if (!shouldIncludeInactive) {
    filter.is_active = true;
  }

  return RoleAssignment.find(filter)
    .populate("role_id", ROLE_POPULATE_FIELDS)
    .populate("assigned_by_staff_id", STAFF_POPULATE_FIELDS)
    .populate("revoked_by_staff_id", STAFF_POPULATE_FIELDS)
    .sort({
      assigned_at: -1,
    });
};

// --------------------------------------------------
// Get Role Staff — جلب موظفي الدور
// --------------------------------------------------

/**
 * Get staff members assigned to a role.
 *
 * By default, only active assignments are returned.
 * Set includeInactive to true to include historical assignments.
 */
export const getRoleStaff = async (role_id, options = {}) => {
  ensureObjectInput(options, "Options");

  const { includeInactive = false } = options;

  const shouldIncludeInactive = ensureIncludeInactive(includeInactive);

  const role = await getExistingRole(role_id);

  const filter = {
    role_id: role._id,
  };

  if (!shouldIncludeInactive) {
    filter.is_active = true;
  }

  return RoleAssignment.find(filter)
    .populate("staff_id", STAFF_POPULATE_FIELDS)
    .populate("assigned_by_staff_id", STAFF_POPULATE_FIELDS)
    .populate("revoked_by_staff_id", STAFF_POPULATE_FIELDS)
    .sort({
      assigned_at: -1,
    });
};

// --------------------------------------------------
// List Role Assignments — استعراض إسنادات الأدوار
// --------------------------------------------------

/**
 * List role assignments with filters and pagination.
 */
export const listRoleAssignments = async (filters = {}) => {
  ensureObjectInput(filters, "Filters");

  const {
    staff_id,
    role_id,
    is_active,
    assigned_by_staff_id,
    revoked_by_staff_id,
    page,
    limit,
  } = filters;

  if (is_active !== undefined && typeof is_active !== "boolean") {
    throw new AppError(400, "is_active must be a Boolean.", "INVALID_FILTER");
  }

  const currentPage = ensurePositiveInteger(page, "page", 1);

  const pageSize = ensurePositiveInteger(limit, "limit", DEFAULT_PAGE_SIZE);

  if (pageSize > MAX_PAGE_SIZE) {
    throw new AppError(
      400,
      `limit cannot exceed ${MAX_PAGE_SIZE}.`,
      "INVALID_PAGINATION",
    );
  }

  const skip = (currentPage - 1) * pageSize;

  if (!Number.isSafeInteger(skip)) {
    throw new AppError(
      400,
      "The requested page exceeds the supported range.",
      "INVALID_PAGINATION",
    );
  }

  const query = {};

  if (staff_id !== undefined) {
    query.staff_id = ensureObjectId(staff_id, "staff_id");
  }

  if (role_id !== undefined) {
    query.role_id = ensureObjectId(role_id, "role_id");
  }

  if (assigned_by_staff_id !== undefined) {
    query.assigned_by_staff_id = ensureObjectId(
      assigned_by_staff_id,
      "assigned_by_staff_id",
    );
  }

  if (revoked_by_staff_id !== undefined) {
    query.revoked_by_staff_id = ensureObjectId(
      revoked_by_staff_id,
      "revoked_by_staff_id",
    );
  }

  if (is_active !== undefined) {
    query.is_active = is_active;
  }

  const [items, total] = await Promise.all([
    RoleAssignment.find(query)
      .populate("staff_id", STAFF_POPULATE_FIELDS)
      .populate("role_id", ROLE_POPULATE_FIELDS)
      .populate("assigned_by_staff_id", STAFF_POPULATE_FIELDS)
      .populate("revoked_by_staff_id", STAFF_POPULATE_FIELDS)
      .sort({
        assigned_at: -1,
      })
      .skip(skip)
      .limit(pageSize),

    RoleAssignment.countDocuments(query),
  ]);

  return {
    items,
    pagination: {
      page: currentPage,
      limit: pageSize,
      total,
      totalPages: Math.ceil(total / pageSize),
    },
  };
};
