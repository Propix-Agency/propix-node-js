
import { beforeEach, describe, expect, it, vi } from "vitest";

const { RoleMock, PermissionMock } = vi.hoisted(() => {
  const Role = vi.fn();

  Role.findById = vi.fn();
  Role.findOne = vi.fn();
  Role.find = vi.fn();

  const Permission = {
    find: vi.fn(),
  };

  return {
    RoleMock: Role,
    PermissionMock: Permission,
  };
});

vi.mock("../../../models/personas/staff/role.model.js", () => ({
  default: RoleMock,
}));

vi.mock("../../../models/personas/staff/permission.model.js", () => ({
  default: PermissionMock,
}));

import {
  createRole,
  getRoleById,
  getRoleByKey,
  listRoles,
  updateRole,
  setRolePermissions,
  setRoleActiveStatus,
} from "./role.service.js";

const ROLE_ID = "507f1f77bcf86cd799439011";
const PERMISSION_ID_A = "507f1f77bcf86cd799439012";
const PERMISSION_ID_B = "507f1f77bcf86cd799439013";
const PERMISSION_ID_C = "507f1f77bcf86cd799439014";

function createRoleDocument(overrides = {}) {
  const role = {
    _id: ROLE_ID,
    role_key: "custom_role",
    name: "Custom Role",
    description: null,
    permission_ids: [],
    is_system: false,
    is_active: true,
    ...overrides,
  };

  role.set = vi.fn(function (updates) {
    Object.assign(this, updates);
  });

  role.save = vi.fn(async function () {
    return this;
  });

  return role;
}

function mockPermissionResults(permissions = []) {
  const select = vi.fn().mockResolvedValue(permissions);

  PermissionMock.find.mockReturnValue({
    select,
  });

  return select;
}

beforeEach(() => {
  vi.clearAllMocks();

  RoleMock.mockImplementation(function (data) {
    Object.assign(this, data);

    this.set = vi.fn(function (updates) {
      Object.assign(this, updates);
    });

    this.save = vi.fn(async function () {
      return this;
    });
  });
});

describe("Role Service", () => {
  describe("createRole", () => {
    it("should create a custom role", async () => {
      const data = {
        role_key: "custom_role",
        name: "Custom Role",
        description: "A custom role.",
      };

      const result = await createRole(data);

      expect(RoleMock).toHaveBeenCalledWith({
        ...data,
        role_key: "custom_role",
        is_system: false,
      });

      expect(result.role_key).toBe("custom_role");
      expect(result.is_system).toBe(false);
      expect(result.save).toHaveBeenCalledOnce();
    });

    it("should normalize role_key", async () => {
      const result = await createRole({
        role_key: "  CUSTOM_ROLE  ",
        name: "Custom Role",
      });

      expect(result.role_key).toBe("custom_role");
    });

    it("should reject non-object data", async () => {
      await expect(createRole(null)).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_ROLE_DATA",
      });
    });

    it("should reject array data", async () => {
      await expect(createRole([])).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_ROLE_DATA",
      });
    });

    it("should reject unsupported fields", async () => {
      await expect(
        createRole({
          role_key: "custom_role",
          name: "Custom Role",
          is_system: true,
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_ROLE_FIELDS",
      });

      expect(RoleMock).not.toHaveBeenCalled();
    });

    it("should not allow creating a system role through this service", async () => {
      const result = await createRole({
        role_key: "custom_role",
        name: "Custom Role",
      });

      expect(result.is_system).toBe(false);
    });

    it("should convert duplicate key errors into ROLE_KEY_CONFLICT", async () => {
      RoleMock.mockImplementationOnce(function (data) {
        Object.assign(this, data);

        this.save = vi.fn().mockRejectedValue({
          code: 11000,
        });
      });

      await expect(
        createRole({
          role_key: "custom_role",
          name: "Custom Role",
        }),
      ).rejects.toMatchObject({
        statusCode: 409,
        code: "ROLE_KEY_CONFLICT",
      });
    });

    it("should rethrow non-duplicate database errors", async () => {
      const databaseError = new Error("Database failure");

      RoleMock.mockImplementationOnce(function (data) {
        Object.assign(this, data);

        this.save = vi.fn().mockRejectedValue(databaseError);
      });

      await expect(
        createRole({
          role_key: "custom_role",
          name: "Custom Role",
        }),
      ).rejects.toBe(databaseError);
    });
  });

  describe("getRoleById", () => {
    it("should retrieve a role by ID", async () => {
      const role = createRoleDocument();

      RoleMock.findById.mockResolvedValue(role);

      const result = await getRoleById(ROLE_ID);

      expect(RoleMock.findById).toHaveBeenCalledWith(ROLE_ID);
      expect(result).toBe(role);
    });

    it("should reject an invalid role ID", async () => {
      await expect(
        getRoleById("invalid-id"),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_REFERENCE",
      });

      expect(RoleMock.findById).not.toHaveBeenCalled();
    });

    it("should throw NotFound when the role does not exist", async () => {
      RoleMock.findById.mockResolvedValue(null);

      await expect(
        getRoleById(ROLE_ID),
      ).rejects.toMatchObject({
        statusCode: 404,
        code: "NOT_FOUND",
      });
    });
  });

  describe("getRoleByKey", () => {
    it("should retrieve a role by key", async () => {
      const role = createRoleDocument();

      RoleMock.findOne.mockResolvedValue(role);

      const result = await getRoleByKey("custom_role");

      expect(RoleMock.findOne).toHaveBeenCalledWith({
        role_key: "custom_role",
      });

      expect(result).toBe(role);
    });

    it("should normalize the role key", async () => {
      RoleMock.findOne.mockResolvedValue(
        createRoleDocument(),
      );

      await getRoleByKey("  CUSTOM_ROLE  ");

      expect(RoleMock.findOne).toHaveBeenCalledWith({
        role_key: "custom_role",
      });
    });

    it("should reject an invalid role key", async () => {
      await expect(
        getRoleByKey("  "),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_ROLE_KEY",
      });
    });

    it("should throw NotFound when the role does not exist", async () => {
      RoleMock.findOne.mockResolvedValue(null);

      await expect(
        getRoleByKey("unknown_role"),
      ).rejects.toMatchObject({
        statusCode: 404,
        code: "NOT_FOUND",
      });
    });
  });

  describe("listRoles", () => {
    it("should retrieve all roles by default", async () => {
      const roles = [
        createRoleDocument(),
        createRoleDocument({
          role_key: "moderator",
          is_system: true,
        }),
      ];

      const sort = vi.fn().mockResolvedValue(roles);

      RoleMock.find.mockReturnValue({
        sort,
      });

      const result = await listRoles();

      expect(RoleMock.find).toHaveBeenCalledWith({});
      expect(sort).toHaveBeenCalledWith({
        role_key: 1,
      });
      expect(result).toBe(roles);
    });

    it("should filter by role_key", async () => {
      const sort = vi.fn().mockResolvedValue([]);

      RoleMock.find.mockReturnValue({ sort });

      await listRoles({
        role_key: " CUSTOM_ROLE ",
      });

      expect(RoleMock.find).toHaveBeenCalledWith({
        role_key: "custom_role",
      });
    });

    it("should filter by is_system", async () => {
      const sort = vi.fn().mockResolvedValue([]);

      RoleMock.find.mockReturnValue({ sort });

      await listRoles({
        is_system: true,
      });

      expect(RoleMock.find).toHaveBeenCalledWith({
        is_system: true,
      });
    });

    it("should filter by is_active", async () => {
      const sort = vi.fn().mockResolvedValue([]);

      RoleMock.find.mockReturnValue({ sort });

      await listRoles({
        is_active: false,
      });

      expect(RoleMock.find).toHaveBeenCalledWith({
        is_active: false,
      });
    });

    it("should support multiple filters", async () => {
      const sort = vi.fn().mockResolvedValue([]);

      RoleMock.find.mockReturnValue({ sort });

      await listRoles({
        is_system: false,
        is_active: true,
      });

      expect(RoleMock.find).toHaveBeenCalledWith({
        is_system: false,
        is_active: true,
      });
    });

    it("should reject unsupported filters", async () => {
      await expect(
        listRoles({
          permission_ids: [PERMISSION_ID_A],
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_ROLE_FIELDS",
      });
    });

    it("should reject non-boolean is_system", async () => {
      await expect(
        listRoles({
          is_system: "true",
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_ROLE_FILTER",
      });
    });

    it("should reject non-boolean is_active", async () => {
      await expect(
        listRoles({
          is_active: 1,
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_ROLE_FILTER",
      });
    });

    it("should reject non-object filters", async () => {
      await expect(
        listRoles(null),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_ROLE_DATA",
      });
    });
  });

  describe("updateRole", () => {
    it("should update editable role fields", async () => {
      const role = createRoleDocument();

      RoleMock.findById.mockResolvedValue(role);

      const updates = {
        name: "Updated Role",
        description: "Updated description.",
      };

      const result = await updateRole(ROLE_ID, updates);

      expect(role.set).toHaveBeenCalledWith(updates);
      expect(role.save).toHaveBeenCalledOnce();
      expect(result).toBe(role);
    });

    it("should reject invalid role IDs", async () => {
      await expect(
        updateRole("invalid-id", {
          name: "Updated Role",
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_REFERENCE",
      });
    });

    it("should reject non-object updates", async () => {
      await expect(
        updateRole(ROLE_ID, null),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_ROLE_DATA",
      });
    });

    it("should reject unsupported fields", async () => {
      await expect(
        updateRole(ROLE_ID, {
          role_key: "another_role",
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_ROLE_FIELDS",
      });
    });

    it.each([
      ["role_key", "another_role"],
      ["is_system", true],
      ["permission_ids", [PERMISSION_ID_A]],
      ["is_active", false],
    ])("should protect the %s field", async (field, value) => {
      await expect(
        updateRole(ROLE_ID, {
          [field]: value,
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_ROLE_FIELDS",
      });
    });

    it("should throw NotFound when the role does not exist", async () => {
      RoleMock.findById.mockResolvedValue(null);

      await expect(
        updateRole(ROLE_ID, {
          name: "Updated Role",
        }),
      ).rejects.toMatchObject({
        statusCode: 404,
        code: "NOT_FOUND",
      });
    });


    it("should allow updating the name of a system role", async () => {
      const role = createRoleDocument({
        is_system: true,
      });

      RoleMock.findById.mockResolvedValue(role);

      const updates = {
        name: "Updated System Role",
      };

      const result = await updateRole(ROLE_ID, updates);

      expect(role.set).toHaveBeenCalledWith(updates);
      expect(role.save).toHaveBeenCalledOnce();
      expect(result).toBe(role);
    });

    it("should allow updating the description of a system role", async () => {
      const role = createRoleDocument({
        is_system: true,
      });

      RoleMock.findById.mockResolvedValue(role);

      const updates = {
        description: "Updated system role description.",
      };

      const result = await updateRole(ROLE_ID, updates);

      expect(role.set).toHaveBeenCalledWith(updates);
      expect(role.save).toHaveBeenCalledOnce();
      expect(result).toBe(role);
    });

  });

  describe("setRolePermissions", () => {
    it("should replace all role permissions", async () => {
      const role = createRoleDocument({
        permission_ids: [PERMISSION_ID_C],
      });

      RoleMock.findById.mockResolvedValue(role);

      mockPermissionResults([
        {
          _id: PERMISSION_ID_A,
          is_active: true,
        },
        {
          _id: PERMISSION_ID_B,
          is_active: true,
        },
      ]);

      const result = await setRolePermissions(ROLE_ID, [
        PERMISSION_ID_A,
        PERMISSION_ID_B,
      ]);

      expect(PermissionMock.find).toHaveBeenCalledWith({
        _id: {
          $in: [PERMISSION_ID_A, PERMISSION_ID_B],
        },
      });

      expect(role.set).toHaveBeenCalledWith({
        permission_ids: [
          PERMISSION_ID_A,
          PERMISSION_ID_B,
        ],
      });

      expect(role.save).toHaveBeenCalledOnce();
      expect(result).toBe(role);
    });

    it("should clear all permissions when an empty array is provided", async () => {
      const role = createRoleDocument({
        permission_ids: [
          PERMISSION_ID_A,
          PERMISSION_ID_B,
        ],
      });

      RoleMock.findById.mockResolvedValue(role);

      const result = await setRolePermissions(ROLE_ID, []);

      expect(PermissionMock.find).not.toHaveBeenCalled();

      expect(role.set).toHaveBeenCalledWith({
        permission_ids: [],
      });

      expect(role.save).toHaveBeenCalledOnce();
      expect(result).toBe(role);
    });

    it("should clear all permissions when permissionIds is omitted", async () => {
      const role = createRoleDocument({
        permission_ids: [PERMISSION_ID_A],
      });

      RoleMock.findById.mockResolvedValue(role);

      await setRolePermissions(ROLE_ID);

      expect(role.set).toHaveBeenCalledWith({
        permission_ids: [],
      });
    });

    it("should reject invalid role IDs", async () => {
      await expect(
        setRolePermissions("invalid-id", []),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_REFERENCE",
      });
    });

    it("should reject invalid permission ID arrays", async () => {
      const role = createRoleDocument();

      RoleMock.findById.mockResolvedValue(role);

      await expect(
        setRolePermissions(ROLE_ID, "invalid"),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_PERMISSION_IDS",
      });
    });

    it("should reject invalid permission IDs", async () => {
      const role = createRoleDocument();

      RoleMock.findById.mockResolvedValue(role);

      await expect(
        setRolePermissions(ROLE_ID, ["invalid-id"]),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_REFERENCE",
      });
    });

    it("should reject duplicate permission IDs", async () => {
      const role = createRoleDocument();

      RoleMock.findById.mockResolvedValue(role);

      await expect(
        setRolePermissions(ROLE_ID, [
          PERMISSION_ID_A,
          PERMISSION_ID_A,
        ]),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "DUPLICATE_PERMISSION_IDS",
      });

      expect(PermissionMock.find).not.toHaveBeenCalled();
    });

    it("should reject missing permissions", async () => {
      const role = createRoleDocument();

      RoleMock.findById.mockResolvedValue(role);

      mockPermissionResults([
        {
          _id: PERMISSION_ID_A,
          is_active: true,
        },
      ]);

      await expect(
        setRolePermissions(ROLE_ID, [
          PERMISSION_ID_A,
          PERMISSION_ID_B,
        ]),
      ).rejects.toMatchObject({
        statusCode: 404,
        code: "PERMISSION_NOT_FOUND",
        details: {
          permission_ids: [PERMISSION_ID_B],
        },
      });

      expect(role.save).not.toHaveBeenCalled();
    });

    it("should reject inactive permissions", async () => {
      const role = createRoleDocument();

      RoleMock.findById.mockResolvedValue(role);

      mockPermissionResults([
        {
          _id: PERMISSION_ID_A,
          is_active: true,
        },
        {
          _id: PERMISSION_ID_B,
          is_active: false,
        },
      ]);

      await expect(
        setRolePermissions(ROLE_ID, [
          PERMISSION_ID_A,
          PERMISSION_ID_B,
        ]),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "PERMISSION_INACTIVE",
        details: {
          permission_ids: [PERMISSION_ID_B],
        },
      });

      expect(role.save).not.toHaveBeenCalled();
    });

    it("should throw NotFound when the role does not exist", async () => {
      RoleMock.findById.mockResolvedValue(null);

      await expect(
        setRolePermissions(ROLE_ID, []),
      ).rejects.toMatchObject({
        statusCode: 404,
        code: "NOT_FOUND",
      });

      expect(PermissionMock.find).not.toHaveBeenCalled();
    });


    it("should reject modifying permissions of a system role", async () => {
      const role = createRoleDocument({
        is_system: true,
      });

      RoleMock.findById.mockResolvedValue(role);

      await expect(
        setRolePermissions(ROLE_ID, [PERMISSION_ID_A]),
      ).rejects.toMatchObject({
        statusCode: 403,
        code: "SYSTEM_ROLE_PROTECTED",
      });

      expect(PermissionMock.find).not.toHaveBeenCalled();
      expect(role.set).not.toHaveBeenCalled();
      expect(role.save).not.toHaveBeenCalled();
    });

    it("should reject clearing permissions of a system role", async () => {
      const role = createRoleDocument({
        is_system: true,
        permission_ids: [PERMISSION_ID_A],
      });

      RoleMock.findById.mockResolvedValue(role);

      await expect(setRolePermissions(ROLE_ID, [])).rejects.toMatchObject({
        statusCode: 403,
        code: "SYSTEM_ROLE_PROTECTED",
      });

      expect(role.set).not.toHaveBeenCalled();
      expect(role.save).not.toHaveBeenCalled();
    });

  });

  describe("setRoleActiveStatus", () => {
    it("should deactivate a role", async () => {
      const role = createRoleDocument();

      RoleMock.findById.mockResolvedValue(role);

      const result = await setRoleActiveStatus(
        ROLE_ID,
        false,
      );

      expect(role.set).toHaveBeenCalledWith({
        is_active: false,
      });

      expect(role.save).toHaveBeenCalledOnce();
      expect(result).toBe(role);
    });

    it("should activate a role", async () => {
      const role = createRoleDocument({
        is_active: false,
      });

      RoleMock.findById.mockResolvedValue(role);

      await setRoleActiveStatus(ROLE_ID, true);

      expect(role.set).toHaveBeenCalledWith({
        is_active: true,
      });
    });

    it("should reject invalid role IDs", async () => {
      await expect(
        setRoleActiveStatus("invalid-id", true),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_REFERENCE",
      });
    });

    it("should reject non-boolean active status", async () => {
      await expect(
        setRoleActiveStatus(ROLE_ID, "true"),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_ROLE_FILTER",
      });
    });

    it("should throw NotFound when the role does not exist", async () => {
      RoleMock.findById.mockResolvedValue(null);

      await expect(
        setRoleActiveStatus(ROLE_ID, false),
      ).rejects.toMatchObject({
        statusCode: 404,
        code: "NOT_FOUND",
      });
    });


    it("should reject deactivating a system role", async () => {
      const role = createRoleDocument({
        is_system: true,
        is_active: true,
      });

      RoleMock.findById.mockResolvedValue(role);

      await expect(setRoleActiveStatus(ROLE_ID, false)).rejects.toMatchObject({
        statusCode: 403,
        code: "SYSTEM_ROLE_PROTECTED",
      });

      expect(role.set).not.toHaveBeenCalled();
      expect(role.save).not.toHaveBeenCalled();
    });

    it("should reject activating an inactive system role", async () => {
      const role = createRoleDocument({
        is_system: true,
        is_active: false,
      });

      RoleMock.findById.mockResolvedValue(role);

      await expect(setRoleActiveStatus(ROLE_ID, true)).rejects.toMatchObject({
        statusCode: 403,
        code: "SYSTEM_ROLE_PROTECTED",
      });

      expect(role.set).not.toHaveBeenCalled();
      expect(role.save).not.toHaveBeenCalled();
    });

  });
});
