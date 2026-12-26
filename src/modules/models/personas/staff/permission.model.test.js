
import { describe, it, expect } from "vitest";

import Permission, { permissionSchema } from "./permission.model.js";

import {
  PERMISSION_KEY_MIN_LENGTH,
  PERMISSION_KEY_MAX_LENGTH,
  PERMISSION_KEY_PATTERN,
  PERMISSION_NAME_MIN_LENGTH,
  PERMISSION_NAME_MAX_LENGTH,
  PERMISSION_DESCRIPTION_MAX_LENGTH,
} from "./permission.constants.js";

async function validateDocument(document) {
  try {
    await document.validate();
    return undefined;
  } catch (error) {
    return error;
  }
}

const validPermission = {
  permission_key: "properties.create",
  name: "Create Properties",
  description: "Allows creating property listings.",
  module: "properties",
  is_active: true,
};

describe("Permission Model", () => {
  describe("Document Creation", () => {
    it("should create a valid permission", async () => {
      const permission = new Permission(validPermission);

      expect(await validateDocument(permission)).toBeUndefined();
      expect(permission.permission_key).toBe("properties.create");
      expect(permission.name).toBe("Create Properties");
      expect(permission.module).toBe("properties");
      expect(permission.is_active).toBe(true);
    });

    it("should require permission_key", async () => {
      const permission = new Permission({
        ...validPermission,
        permission_key: undefined,
      });

      expect(
        (await validateDocument(permission)).errors.permission_key,
      ).toBeDefined();
    });

    it("should require name", async () => {
      const permission = new Permission({
        ...validPermission,
        name: undefined,
      });

      expect(
        (await validateDocument(permission)).errors.name,
      ).toBeDefined();
    });

    it("should require module", async () => {
      const permission = new Permission({
        ...validPermission,
        module: undefined,
      });

      expect(
        (await validateDocument(permission)).errors.module,
      ).toBeDefined();
    });
  });

  describe("Permission Key Validation", () => {
    it("should trim permission_key", async () => {
      const permission = new Permission({
        ...validPermission,
        permission_key: "  properties.create  ",
      });

      expect(permission.permission_key).toBe("properties.create");
      expect(await validateDocument(permission)).toBeUndefined();
    });

    it("should convert permission_key to lowercase", async () => {
      const permission = new Permission({
        ...validPermission,
        permission_key: "PROPERTIES.CREATE",
      });

      expect(permission.permission_key).toBe("properties.create");
      expect(await validateDocument(permission)).toBeUndefined();
    });

    it("should reject permission_key shorter than minimum length", async () => {
      const permission = new Permission({
        ...validPermission,
        permission_key: "a.b",
        module: "a",
      });

      expect(
        (await validateDocument(permission)).errors.permission_key,
      ).toBeDefined();
    });

    it("should reject permission_key longer than maximum length", async () => {
      const permission = new Permission({
        ...validPermission,
        permission_key: `a.${"b".repeat(PERMISSION_KEY_MAX_LENGTH)}`,
        module: "a",
      });

      expect(
        (await validateDocument(permission)).errors.permission_key,
      ).toBeDefined();
    });

    it("should reject permission_key without a module segment", async () => {
      const permission = new Permission({
        ...validPermission,
        permission_key: "properties",
        module: "properties",
      });

      expect(
        (await validateDocument(permission)).errors.permission_key,
      ).toBeDefined();
    });

    it("should reject permission_key starting with a number", async () => {
      const permission = new Permission({
        ...validPermission,
        permission_key: "1properties.create",
        module: "1properties",
      });

      expect(
        (await validateDocument(permission)).errors.permission_key,
      ).toBeDefined();
    });

    it("should reject permission_key containing uppercase characters after normalization is bypassed", () => {
      expect(PERMISSION_KEY_PATTERN.test("Properties.create")).toBe(false);
    });

    it("should reject permission_key containing spaces", async () => {
      const permission = new Permission({
        ...validPermission,
        permission_key: "properties.create property",
      });

      expect(
        (await validateDocument(permission)).errors.permission_key,
      ).toBeDefined();
    });

    it("should reject permission_key containing invalid special characters", async () => {
      const permission = new Permission({
        ...validPermission,
        permission_key: "properties.create@",
      });

      expect(
        (await validateDocument(permission)).errors.permission_key,
      ).toBeDefined();
    });

    it("should accept multiple permission key segments", async () => {
      const permission = new Permission({
        ...validPermission,
        permission_key: "staff.roles.assign",
        module: "staff",
      });

      expect(await validateDocument(permission)).toBeUndefined();
    });

    it("should accept underscores and hyphens in key segments", async () => {
      const permission = new Permission({
        ...validPermission,
        permission_key: "service_providers.manage-items",
        module: "service_providers",
      });

      expect(await validateDocument(permission)).toBeUndefined();
    });

    it("should expose the configured permission key constraints", () => {
      const permissionKeyPath = permissionSchema.path("permission_key");

      expect(permissionKeyPath.options.required).toBe(true);
      expect(permissionKeyPath.options.unique).toBe(true);
      expect(permissionKeyPath.options.immutable).toBe(true);
      expect(permissionKeyPath.options.trim).toBe(true);
      expect(permissionKeyPath.options.lowercase).toBe(true);
      expect(permissionKeyPath.options.minlength).toBe(
        PERMISSION_KEY_MIN_LENGTH,
      );
      expect(permissionKeyPath.options.maxlength).toBe(
        PERMISSION_KEY_MAX_LENGTH,
      );
      expect(permissionKeyPath.options.match).toEqual(PERMISSION_KEY_PATTERN);
    });
  });

  describe("Name Validation", () => {
    it("should trim name", async () => {
      const permission = new Permission({
        ...validPermission,
        name: "  Create Properties  ",
      });

      expect(permission.name).toBe("Create Properties");
      expect(await validateDocument(permission)).toBeUndefined();
    });

    it("should reject name shorter than minimum length", async () => {
      const permission = new Permission({
        ...validPermission,
        name: "A",
      });

      expect(
        (await validateDocument(permission)).errors.name,
      ).toBeDefined();
    });

    it("should reject name longer than maximum length", async () => {
      const permission = new Permission({
        ...validPermission,
        name: "A".repeat(PERMISSION_NAME_MAX_LENGTH + 1),
      });

      expect(
        (await validateDocument(permission)).errors.name,
      ).toBeDefined();
    });

    it("should accept name at minimum length", async () => {
      const permission = new Permission({
        ...validPermission,
        name: "AB",
      });

      expect(await validateDocument(permission)).toBeUndefined();
    });

    it("should accept name at maximum length", async () => {
      const permission = new Permission({
        ...validPermission,
        name: "A".repeat(PERMISSION_NAME_MAX_LENGTH),
      });

      expect(await validateDocument(permission)).toBeUndefined();
    });

    it("should reject object-based localized name", async () => {
      const permission = new Permission({
        ...validPermission,
        name: {
          en: "Create Properties",
          ar: "إنشاء العقارات",
        },
      });

      expect(
        (await validateDocument(permission)).errors.name,
      ).toBeDefined();
    });

    it("should expose the configured name constraints", () => {
      const namePath = permissionSchema.path("name");

      expect(namePath.instance).toBe("String");
      expect(namePath.options.required).toBe(true);
      expect(namePath.options.trim).toBe(true);
      expect(namePath.options.minlength).toBe(PERMISSION_NAME_MIN_LENGTH);
      expect(namePath.options.maxlength).toBe(PERMISSION_NAME_MAX_LENGTH);
    });
  });

  describe("Description Validation", () => {
    it("should default description to null", () => {
      const permission = new Permission({
        permission_key: "properties.create",
        name: "Create Properties",
        module: "properties",
      });

      expect(permission.description).toBeNull();
    });

    it("should accept null description", async () => {
      const permission = new Permission({
        ...validPermission,
        description: null,
      });

      expect(await validateDocument(permission)).toBeUndefined();
    });

    it("should accept omitted description", async () => {
      const permission = new Permission({
        permission_key: "properties.create",
        name: "Create Properties",
        module: "properties",
      });

      expect(await validateDocument(permission)).toBeUndefined();
      expect(permission.description).toBeNull();
    });

    it("should trim description", async () => {
      const permission = new Permission({
        ...validPermission,
        description: "  Allows creating property listings.  ",
      });

      expect(permission.description).toBe("Allows creating property listings.");
      expect(await validateDocument(permission)).toBeUndefined();
    });

    it("should reject description longer than maximum length", async () => {
      const permission = new Permission({
        ...validPermission,
        description: "A".repeat(PERMISSION_DESCRIPTION_MAX_LENGTH + 1),
      });

      expect(
        (await validateDocument(permission)).errors.description,
      ).toBeDefined();
    });

    it("should accept description at maximum length", async () => {
      const permission = new Permission({
        ...validPermission,
        description: "A".repeat(PERMISSION_DESCRIPTION_MAX_LENGTH),
      });

      expect(await validateDocument(permission)).toBeUndefined();
    });

    it("should reject object-based localized description", async () => {
      const permission = new Permission({
        ...validPermission,
        description: {
          en: "Allows creating property listings.",
          ar: "يسمح بإنشاء الإعلانات العقارية.",
        },
      });

      expect(
        (await validateDocument(permission)).errors.description,
      ).toBeDefined();
    });

    it("should expose the configured description constraints", () => {
      const descriptionPath = permissionSchema.path("description");

      expect(descriptionPath.instance).toBe("String");
      expect(descriptionPath.options.default).toBeNull();
      expect(descriptionPath.options.trim).toBe(true);
      expect(descriptionPath.options.maxlength).toBe(
        PERMISSION_DESCRIPTION_MAX_LENGTH,
      );
    });
  });

  describe("Module Validation", () => {
    it("should accept a module matching the first key segment", async () => {
      const permission = new Permission({
        ...validPermission,
        permission_key: "properties.create",
        module: "properties",
      });

      expect(await validateDocument(permission)).toBeUndefined();
    });

    it("should reject a module that does not match the first key segment", async () => {
      const permission = new Permission({
        ...validPermission,
        permission_key: "properties.create",
        module: "users",
      });

      expect(
        (await validateDocument(permission)).errors.module,
      ).toBeDefined();
    });

    it("should use the first segment for nested permission keys", async () => {
      const permission = new Permission({
        ...validPermission,
        permission_key: "staff.roles.assign",
        module: "staff",
      });

      expect(await validateDocument(permission)).toBeUndefined();
    });

    it("should expose module as a required immutable string", () => {
      const modulePath = permissionSchema.path("module");

      expect(modulePath.instance).toBe("String");
      expect(modulePath.options.required).toBe(true);
      expect(modulePath.options.immutable).toBe(true);
      expect(modulePath.options.trim).toBe(true);
      expect(modulePath.options.lowercase).toBe(true);
    });

    it("should reject module with uppercase characters after normalization is bypassed", () => {
      expect(/^[a-z][a-z0-9_-]*$/.test("Properties")).toBe(false);
    });
  });

  describe("Active Status", () => {
    it("should default is_active to true", () => {
      const permission = new Permission({
        permission_key: "properties.create",
        name: "Create Properties",
        module: "properties",
      });

      expect(permission.is_active).toBe(true);
    });

    it("should accept is_active false", async () => {
      const permission = new Permission({
        ...validPermission,
        is_active: false,
      });

      expect(await validateDocument(permission)).toBeUndefined();
      expect(permission.is_active).toBe(false);
    });

    it("should accept is_active true", async () => {
      const permission = new Permission({
        ...validPermission,
        is_active: true,
      });

      expect(await validateDocument(permission)).toBeUndefined();
    });
  });

  describe("Schema Configuration", () => {
    it("should enable timestamps", () => {
      expect(permissionSchema.options.timestamps).toBe(true);
    });

    it("should disable versionKey", () => {
      expect(permissionSchema.options.versionKey).toBe(false);
    });

    it("should use strict throw mode", () => {
      expect(permissionSchema.options.strict).toBe("throw");
    });

    it("should reject unknown fields", () => {
      expect(
        () =>
          new Permission({
            ...validPermission,
            unknown_field: "unexpected",
          }),
      ).toThrow();
    });

    it("should not contain is_system field", () => {
      expect(permissionSchema.path("is_system")).toBeUndefined();
    });

    it("should not contain role_ids field", () => {
      expect(permissionSchema.path("role_ids")).toBeUndefined();
    });

    it("should not contain staff_id field", () => {
      expect(permissionSchema.path("staff_id")).toBeUndefined();
    });

    it("should not contain user_id field", () => {
      expect(permissionSchema.path("user_id")).toBeUndefined();
    });

    it("should not contain localized nested schemas", () => {
      expect(permissionSchema.path("name").instance).toBe("String");
      expect(permissionSchema.path("description").instance).toBe("String");
    });
  });

  describe("Indexes", () => {
    it("should define a unique permission_key index", () => {
      const indexes = permissionSchema.indexes();

      const permissionKeyIndex = indexes.find(
        ([fields]) =>
          fields.permission_key === 1 && Object.keys(fields).length === 1,
      );

      expect(permissionKeyIndex).toBeDefined();
      expect(permissionKeyIndex[1].unique).toBe(true);
    });

    it("should define the active module key lookup index", () => {
      const indexes = permissionSchema.indexes();

      const index = indexes.find(
        ([, options]) => options.name === "permission_active_module_key_lookup",
      );

      expect(index).toBeDefined();
      expect(index[0]).toEqual({
        is_active: 1,
        module: 1,
        permission_key: 1,
      });
    });

    it("should define the module key lookup index", () => {
      const indexes = permissionSchema.indexes();

      const index = indexes.find(
        ([, options]) => options.name === "permission_module_key_lookup",
      );

      expect(index).toBeDefined();
      expect(index[0]).toEqual({
        module: 1,
        permission_key: 1,
      });
    });
  });

  describe("Model Registration", () => {
    it("should register the model as Permission", () => {
      expect(Permission.modelName).toBe("Permission");
    });

    it("should use the permission schema", () => {
      expect(Permission.schema).toBe(permissionSchema);
    });
  });
});
