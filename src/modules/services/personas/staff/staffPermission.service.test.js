import { beforeEach, describe, expect, it, vi } from "vitest";

const { staffFindById, assignmentFind } = vi.hoisted(() => ({
  staffFindById: vi.fn(),
  assignmentFind: vi.fn(),
}));

vi.mock("../../../models/personas/staff/staff.model.js", () => ({
  default: {
    findById: staffFindById,
  },
}));

vi.mock("../../../models/personas/staff/roleAssignment.model.js", () => ({
  default: {
    find: assignmentFind,
  },
}));

import {
  getEffectiveStaffPermissions,
  hasStaffPermission,
  hasAnyStaffPermission,
  hasAllStaffPermissions,
} from "./staffPermission.service.js";

// --------------------------------------------------
// Test Data — بيانات الاختبار
// --------------------------------------------------

const STAFF_ID = "650000000000000000000001";
const SECOND_STAFF_ID = "650000000000000000000002";

const ROLE_ID_A = "650000000000000000000003";
const ROLE_ID_B = "650000000000000000000004";

const PERMISSION_ID_A = "650000000000000000000005";
const PERMISSION_ID_B = "650000000000000000000006";
const PERMISSION_ID_C = "650000000000000000000007";

const createPermission = (overrides = {}) => ({
  _id: PERMISSION_ID_A,
  permission_key: "properties.create",
  is_active: true,
  ...overrides,
});

const createRole = (overrides = {}) => ({
  _id: ROLE_ID_A,
  role_key: "property_manager",
  is_active: true,
  permission_ids: [],
  ...overrides,
});

const createAssignment = (overrides = {}) => ({
  _id: "650000000000000000000008",
  staff_id: STAFF_ID,
  role_id: createRole(),
  is_active: true,
  ...overrides,
});

const createStaff = (overrides = {}) => ({
  _id: STAFF_ID,
  employment_status: "active",
  ...overrides,
});

// --------------------------------------------------
// Mock Helpers — أدوات المحاكاة
// --------------------------------------------------

const mockStaff = (staff = createStaff()) => {
  const select = vi.fn().mockResolvedValue(staff);

  staffFindById.mockReturnValue({
    select,
  });

  return select;
};

const mockAssignments = (assignments = []) => {
  const populate = vi.fn().mockResolvedValue(assignments);

  assignmentFind.mockReturnValue({
    populate,
  });

  return populate;
};

const expectAppError = async (promise, status, code) => {
  await expect(promise).rejects.toMatchObject({
    statusCode: status,
    code,
  });
};

beforeEach(() => {
  vi.clearAllMocks();

  mockStaff();
  mockAssignments();
});

// --------------------------------------------------
// Staff Permission Service Tests
// --------------------------------------------------

describe("Staff Permission Service", () => {
  describe("getEffectiveStaffPermissions", () => {
    it("should reject an invalid staff ID", async () => {
      await expectAppError(
        getEffectiveStaffPermissions("invalid-id"),
        400,
        "INVALID_STAFF_ID",
      );

      expect(staffFindById).not.toHaveBeenCalled();
    });

    it("should reject a missing staff member", async () => {
      mockStaff(null);

      await expectAppError(
        getEffectiveStaffPermissions(STAFF_ID),
        404,
        "STAFF_NOT_FOUND",
      );

      expect(assignmentFind).not.toHaveBeenCalled();
    });

    it("should return no permissions for inactive staff", async () => {
      mockStaff(
        createStaff({
          employment_status: "terminated",
        }),
      );

      const result = await getEffectiveStaffPermissions(STAFF_ID);

      expect(result).toEqual({
        staff_id: STAFF_ID,
        staff_status: "terminated",
        is_active: false,
        role_keys: [],
        permission_keys: [],
      });

      expect(assignmentFind).not.toHaveBeenCalled();
    });

    it("should return no permissions when staff is suspended", async () => {
      mockStaff(
        createStaff({
          employment_status: "suspended",
        }),
      );

      const result = await getEffectiveStaffPermissions(STAFF_ID);

      expect(result.is_active).toBe(false);
      expect(result.permission_keys).toEqual([]);

      expect(assignmentFind).not.toHaveBeenCalled();
    });

    it("should query only active role assignments", async () => {
      const populate = mockAssignments([]);

      await getEffectiveStaffPermissions(STAFF_ID);

      expect(assignmentFind).toHaveBeenCalledWith({
        staff_id: STAFF_ID,
        is_active: true,
      });

      expect(populate).toHaveBeenCalledOnce();
    });

    it("should populate role and permission information", async () => {
      const populate = mockAssignments([]);

      await getEffectiveStaffPermissions(STAFF_ID);

      expect(populate).toHaveBeenCalledWith({
        path: "role_id",
        select: "_id role_key is_active permission_ids",
        populate: {
          path: "permission_ids",
          select: "_id permission_key is_active",
        },
      });
    });

    it("should return effective permissions from an active role", async () => {
      mockAssignments([
        createAssignment({
          role_id: createRole({
            permission_ids: [
              createPermission(),
              createPermission({
                _id: PERMISSION_ID_B,
                permission_key: "properties.update",
              }),
            ],
          }),
        }),
      ]);

      const result = await getEffectiveStaffPermissions(STAFF_ID);

      expect(result.is_active).toBe(true);

      expect(result.role_keys).toEqual(["property_manager"]);

      expect(result.permission_keys).toEqual([
        "properties.create",
        "properties.update",
      ]);
    });

    it("should ignore inactive role assignments returned by the query", async () => {
      mockAssignments([
        createAssignment({
          is_active: false,
          role_id: createRole({
            permission_ids: [createPermission()],
          }),
        }),
      ]);

      const result = await getEffectiveStaffPermissions(STAFF_ID);

      expect(result.permission_keys).toEqual([]);
    });

    it("should ignore missing roles", async () => {
      mockAssignments([
        createAssignment({
          role_id: null,
        }),
      ]);

      const result = await getEffectiveStaffPermissions(STAFF_ID);

      expect(result.role_keys).toEqual([]);
      expect(result.permission_keys).toEqual([]);
    });

    it("should ignore inactive roles", async () => {
      mockAssignments([
        createAssignment({
          role_id: createRole({
            is_active: false,
            permission_ids: [createPermission()],
          }),
        }),
      ]);

      const result = await getEffectiveStaffPermissions(STAFF_ID);

      expect(result.role_keys).toEqual([]);
      expect(result.permission_keys).toEqual([]);
    });

    it("should ignore missing permissions", async () => {
      mockAssignments([
        createAssignment({
          role_id: createRole({
            permission_ids: [null, createPermission()],
          }),
        }),
      ]);

      const result = await getEffectiveStaffPermissions(STAFF_ID);

      expect(result.permission_keys).toEqual(["properties.create"]);
    });

    it("should ignore inactive permissions", async () => {
      mockAssignments([
        createAssignment({
          role_id: createRole({
            permission_ids: [
              createPermission({
                is_active: false,
              }),
            ],
          }),
        }),
      ]);

      const result = await getEffectiveStaffPermissions(STAFF_ID);

      expect(result.permission_keys).toEqual([]);
    });

    it("should ignore invalid permission keys", async () => {
      mockAssignments([
        createAssignment({
          role_id: createRole({
            permission_ids: [
              createPermission({
                permission_key: "INVALID",
              }),
            ],
          }),
        }),
      ]);

      const result = await getEffectiveStaffPermissions(STAFF_ID);

      expect(result.permission_keys).toEqual([]);
    });

    it("should combine permissions from multiple active roles", async () => {
      mockAssignments([
        createAssignment({
          role_id: createRole({
            role_key: "property_manager",
            permission_ids: [createPermission()],
          }),
        }),
        createAssignment({
          role_id: createRole({
            _id: ROLE_ID_B,
            role_key: "property_editor",
            permission_ids: [
              createPermission({
                _id: PERMISSION_ID_B,
                permission_key: "properties.update",
              }),
            ],
          }),
        }),
      ]);

      const result = await getEffectiveStaffPermissions(STAFF_ID);

      expect(result.role_keys).toEqual(["property_editor", "property_manager"]);

      expect(result.permission_keys).toEqual([
        "properties.create",
        "properties.update",
      ]);
    });

    it("should remove duplicate permissions across roles", async () => {
      mockAssignments([
        createAssignment({
          role_id: createRole({
            permission_ids: [createPermission()],
          }),
        }),
        createAssignment({
          role_id: createRole({
            _id: ROLE_ID_B,
            role_key: "property_editor",
            permission_ids: [createPermission()],
          }),
        }),
      ]);

      const result = await getEffectiveStaffPermissions(STAFF_ID);

      expect(result.permission_keys).toEqual(["properties.create"]);
    });

    it("should sort role keys and permission keys", async () => {
      mockAssignments([
        createAssignment({
          role_id: createRole({
            role_key: "z_role",
            permission_ids: [
              createPermission({
                permission_key: "users.update",
              }),
            ],
          }),
        }),
        createAssignment({
          role_id: createRole({
            _id: ROLE_ID_B,
            role_key: "a_role",
            permission_ids: [
              createPermission({
                _id: PERMISSION_ID_B,
                permission_key: "properties.create",
              }),
            ],
          }),
        }),
      ]);

      const result = await getEffectiveStaffPermissions(STAFF_ID);

      expect(result.role_keys).toEqual(["a_role", "z_role"]);

      expect(result.permission_keys).toEqual([
        "properties.create",
        "users.update",
      ]);
    });

    it("should return empty permissions when no active assignments exist", async () => {
      mockAssignments([]);

      const result = await getEffectiveStaffPermissions(STAFF_ID);

      expect(result.role_keys).toEqual([]);
      expect(result.permission_keys).toEqual([]);
    });

    it("should propagate database errors", async () => {
      const databaseError = new Error("Database failure");

      staffFindById.mockReturnValue({
        select: vi.fn().mockRejectedValue(databaseError),
      });

      await expect(getEffectiveStaffPermissions(STAFF_ID)).rejects.toBe(
        databaseError,
      );
    });
  });

  // --------------------------------------------------
  // hasStaffPermission
  // --------------------------------------------------

  describe("hasStaffPermission", () => {
    it("should return true when staff has the permission", async () => {
      mockAssignments([
        createAssignment({
          role_id: createRole({
            permission_ids: [createPermission()],
          }),
        }),
      ]);

      await expect(
        hasStaffPermission(STAFF_ID, "properties.create"),
      ).resolves.toBe(true);
    });

    it("should return false when staff does not have the permission", async () => {
      mockAssignments([]);

      await expect(
        hasStaffPermission(STAFF_ID, "properties.create"),
      ).resolves.toBe(false);
    });

    it("should reject an invalid permission key", async () => {
      await expectAppError(
        hasStaffPermission(STAFF_ID, "INVALID"),
        400,
        "INVALID_PERMISSION_KEY",
      );

      expect(staffFindById).not.toHaveBeenCalled();
    });
  });

  // --------------------------------------------------
  // hasAnyStaffPermission
  // --------------------------------------------------

  describe("hasAnyStaffPermission", () => {
    it("should return true when at least one permission exists", async () => {
      mockAssignments([
        createAssignment({
          role_id: createRole({
            permission_ids: [createPermission()],
          }),
        }),
      ]);

      await expect(
        hasAnyStaffPermission(STAFF_ID, [
          "properties.create",
          "properties.delete",
        ]),
      ).resolves.toBe(true);
    });

    it("should return false when none of the permissions exist", async () => {
      mockAssignments([]);

      await expect(
        hasAnyStaffPermission(STAFF_ID, [
          "properties.create",
          "properties.delete",
        ]),
      ).resolves.toBe(false);
    });

    it("should reject an empty permission list", async () => {
      await expectAppError(
        hasAnyStaffPermission(STAFF_ID, []),
        400,
        "INVALID_PERMISSION_KEYS",
      );
    });

    it("should reject invalid permission keys", async () => {
      await expectAppError(
        hasAnyStaffPermission(STAFF_ID, ["properties.create", "INVALID"]),
        400,
        "INVALID_PERMISSION_KEY",
      );
    });
  });

  // --------------------------------------------------
  // hasAllStaffPermissions
  // --------------------------------------------------

  describe("hasAllStaffPermissions", () => {
    it("should return true when all permissions exist", async () => {
      mockAssignments([
        createAssignment({
          role_id: createRole({
            permission_ids: [
              createPermission(),
              createPermission({
                _id: PERMISSION_ID_B,
                permission_key: "properties.update",
              }),
            ],
          }),
        }),
      ]);

      await expect(
        hasAllStaffPermissions(STAFF_ID, [
          "properties.create",
          "properties.update",
        ]),
      ).resolves.toBe(true);
    });

    it("should return false when one permission is missing", async () => {
      mockAssignments([
        createAssignment({
          role_id: createRole({
            permission_ids: [createPermission()],
          }),
        }),
      ]);

      await expect(
        hasAllStaffPermissions(STAFF_ID, [
          "properties.create",
          "properties.delete",
        ]),
      ).resolves.toBe(false);
    });

    it("should reject an empty permission list", async () => {
      await expectAppError(
        hasAllStaffPermissions(STAFF_ID, []),
        400,
        "INVALID_PERMISSION_KEYS",
      );
    });
  });
});
