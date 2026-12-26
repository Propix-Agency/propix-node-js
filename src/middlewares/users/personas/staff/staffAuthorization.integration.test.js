import { randomUUID } from "node:crypto";

import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import mongoose from "mongoose";

import {
  connectTestDatabase,
  disconnectTestDatabase,
} from "../../../../tests/setup/testDatabase.js";

import Permission from "../../../../modules/models/personas/staff/permission.model.js";
import Role from "../../../../modules/models/personas/staff/role.model.js";
import RoleAssignment from "../../../../modules/models/personas/staff/roleAssignment.model.js";
import StaffProfile from "../../../../modules/models/personas/staff/staff.model.js";

import { requireStaffPermission } from "./staffAuthorization.middleware.js";

// --------------------------------------------------
// Test Data Tracking — تتبع بيانات الاختبار
// --------------------------------------------------

const createdRecords = {
  staff: [],
  roles: [],
  permissions: [],
  assignments: [],
};

const createToken = () => randomUUID().replaceAll("-", "");

const track = (collection, document) => {
  createdRecords[collection].push(document._id);
  return document;
};

// --------------------------------------------------
// Test Factories — إنشاء بيانات الاختبار
// --------------------------------------------------

const createStaff = async () => {
  const token = createToken();

  return track(
    "staff",
    await StaffProfile.create({
      user_id: new mongoose.Types.ObjectId(),
      employee_code: `T_${token.slice(0, 24).toUpperCase()}`,
      department: "technical",
      job_title: {
        ar: "موظف تقني",
        en: "Technical Staff",
      },
      employment_type: "full_time",
      employment_status: "active",
      hired_at: new Date(),
    }),
  );
};

const createPermission = async () => {
  const moduleKey = `test_${createToken()}`;

  return track(
    "permissions",
    await Permission.create({
      permission_key: `${moduleKey}.read`,
      name: "Read test records",
      module: moduleKey,
      is_active: true,
    }),
  );
};

const createRole = async (permissions = []) => {
  return track(
    "roles",
    await Role.create({
      role_key: `test_${createToken()}`,
      name: "Integration Test Role",
      description: "Role created for integration testing.",
      permission_ids: permissions.map((permission) => permission._id),
      is_system: false,
      is_active: true,
    }),
  );
};

const assignRole = async (staff, role) => {
  return track(
    "assignments",
    await RoleAssignment.create({
      staff_id: staff._id,
      role_id: role._id,
      assigned_by_staff_id: null,
      assigned_at: new Date(),
      is_active: true,
    }),
  );
};

const createAuthorizedScenario = async () => {
  const staff = await createStaff();
  const permission = await createPermission();
  const role = await createRole([permission]);

  const assignment = await assignRole(staff, role);

  return {
    staff,
    permission,
    role,
    assignment,
  };
};

// --------------------------------------------------
// Middleware Runner — تشغيل Middleware
// --------------------------------------------------

const runMiddleware = async (middleware, req = {}) => {
  return new Promise((resolve) => {
    const next = (error) => {
      resolve({
        error: error ?? null,
        req,
      });
    };

    Promise.resolve(middleware(req, {}, next)).catch((error) => {
      resolve({
        error,
        req,
      });
    });
  });
};

// --------------------------------------------------
// Cleanup — تنظيف بيانات الاختبار
// --------------------------------------------------

const cleanupTestRecords = async () => {
  await RoleAssignment.deleteMany({
    _id: { $in: createdRecords.assignments },
  });

  await Role.deleteMany({
    _id: { $in: createdRecords.roles },
  });

  await Permission.deleteMany({
    _id: { $in: createdRecords.permissions },
  });

  await StaffProfile.deleteMany({
    _id: { $in: createdRecords.staff },
  });

  createdRecords.assignments = [];
  createdRecords.roles = [];
  createdRecords.permissions = [];
  createdRecords.staff = [];
};

// --------------------------------------------------
// Integration Tests — اختبارات التكامل
// --------------------------------------------------

describe("Staff Authorization Middleware Integration", () => {
  beforeAll(async () => {
    await connectTestDatabase();
  }, 20000);

  afterEach(async () => {
    await cleanupTestRecords();
  }, 30000);

  afterAll(async () => {
    await disconnectTestDatabase();
  });

  it("should allow an active staff member with the required permission", async () => {
    const { staff, permission } = await createAuthorizedScenario();

    const middleware = requireStaffPermission(permission.permission_key, {
      resolveStaffId: () => staff._id.toString(),
    });

    const result = await runMiddleware(middleware);

    expect(result.error).toBeNull();

    expect(result.req.staffAuthorization).toBeDefined();

    expect(result.req.staffAuthorization.permission_keys).toContain(
      permission.permission_key,
    );
  });

  it("should deny staff without the required permission", async () => {
    const { staff } = await createAuthorizedScenario();

    const middleware = requireStaffPermission("properties.delete", {
      resolveStaffId: () => staff._id.toString(),
    });

    const result = await runMiddleware(middleware);

    expect(result.error).toBeDefined();
    expect(result.error.statusCode).toBe(403);
    expect(result.error.code).toBe("STAFF_PERMISSION_DENIED");
  });

  it("should deny inactive staff members", async () => {
    const { staff, permission } = await createAuthorizedScenario();

    staff.employment_status = "suspended";
    await staff.save();

    const middleware = requireStaffPermission(permission.permission_key, {
      resolveStaffId: () => staff._id.toString(),
    });

    const result = await runMiddleware(middleware);

    expect(result.error).toBeDefined();
    expect(result.error.statusCode).toBe(403);
    expect(result.error.code).toBe("STAFF_ACCOUNT_INACTIVE");
  });

  it("should deny access when the role assignment is inactive", async () => {
    const { staff, permission, assignment } = await createAuthorizedScenario();

    assignment.is_active = false;
    assignment.revoked_at = new Date();
    assignment.revoked_by_staff_id = null;
    assignment.revocation_reason = "Integration test";

    await assignment.save();

    const middleware = requireStaffPermission(permission.permission_key, {
      resolveStaffId: () => staff._id.toString(),
    });

    const result = await runMiddleware(middleware);

    expect(result.error).toBeDefined();
    expect(result.error.code).toBe("STAFF_PERMISSION_DENIED");
  });

  it("should deny access when the assigned role is inactive", async () => {
    const { staff, permission, role } = await createAuthorizedScenario();

    role.is_active = false;
    await role.save();

    const middleware = requireStaffPermission(permission.permission_key, {
      resolveStaffId: () => staff._id.toString(),
    });

    const result = await runMiddleware(middleware);

    expect(result.error).toBeDefined();
    expect(result.error.code).toBe("STAFF_PERMISSION_DENIED");
  });

  it("should deny access when the required permission is inactive", async () => {
    const { staff, permission } = await createAuthorizedScenario();

    permission.is_active = false;
    await permission.save();

    const middleware = requireStaffPermission(permission.permission_key, {
      resolveStaffId: () => staff._id.toString(),
    });

    const result = await runMiddleware(middleware);

    expect(result.error).toBeDefined();
    expect(result.error.code).toBe("STAFF_PERMISSION_DENIED");
  });

  it("should resolve permissions granted through multiple roles", async () => {
    const staff = await createStaff();

    const firstPermission = await createPermission();
    const secondPermission = await createPermission();

    const firstRole = await createRole([firstPermission]);
    const secondRole = await createRole([secondPermission]);

    await assignRole(staff, firstRole);
    await assignRole(staff, secondRole);

    const middleware = requireStaffPermission(secondPermission.permission_key, {
      resolveStaffId: () => staff._id.toString(),
    });

    const result = await runMiddleware(middleware);

    expect(result.error).toBeNull();

    expect(result.req.staffAuthorization.permission_keys).toContain(
      secondPermission.permission_key,
    );

    expect(result.req.staffAuthorization.role_keys).toContain(
      secondRole.role_key,
    );
  });

  it("should restore access after reactivating an inactive role", async () => {
    const { staff, permission, role } = await createAuthorizedScenario();

    role.is_active = false;
    await role.save();

    const middleware = requireStaffPermission(permission.permission_key, {
      resolveStaffId: () => staff._id.toString(),
    });

    const deniedResult = await runMiddleware(middleware);

    expect(deniedResult.error).toBeDefined();
    expect(deniedResult.error.code).toBe("STAFF_PERMISSION_DENIED");

    role.is_active = true;
    await role.save();

    const allowedResult = await runMiddleware(middleware);

    expect(allowedResult.error).toBeNull();

    expect(allowedResult.req.staffAuthorization.permission_keys).toContain(
      permission.permission_key,
    );
  });
}, 30000);
