import mongoose from "mongoose";
import { describe, it, expect } from "vitest";

import Role, { roleSchema } from "./role.model.js";

import {
  SYSTEM_ROLE_KEYS,
  ROLE_KEY_MIN_LENGTH,
  ROLE_KEY_MAX_LENGTH,
  ROLE_KEY_PATTERN,
} from "./role.constants.js";

const validRole = {
  role_key: "property_moderator",

  name: "Property Moderator",

  description: "Responsible for reviewing property listings.",

  permission_ids: [
    new mongoose.Types.ObjectId(),
    new mongoose.Types.ObjectId(),
  ],

  is_system: false,
  is_active: true,
};

describe("Role Model", () => {
  it("should create a valid role", async () => {
    const role = new Role(validRole);

    await expect(role.validate()).resolves.toBeUndefined();
  });

  it("should require role_key", async () => {
    const role = new Role({
      ...validRole,
      role_key: undefined,
    });

    await expect(role.validate()).rejects.toThrow();
  });

  it("should require name", async () => {
    const role = new Role({
      ...validRole,
      name: undefined,
    });

    await expect(role.validate()).rejects.toThrow();
  });

  it("should trim and lowercase role_key", () => {
    const role = new Role({
      ...validRole,
      role_key: "  PROPERTY_MODERATOR  ",
    });

    expect(role.role_key).toBe("property_moderator");
  });

  it("should reject role_key shorter than minimum length", async () => {
    const role = new Role({
      ...validRole,
      role_key: "ab",
    });

    await expect(role.validate()).rejects.toThrow();
  });

  it("should reject role_key exceeding maximum length", async () => {
    const role = new Role({
      ...validRole,
      role_key: "a".repeat(ROLE_KEY_MAX_LENGTH + 1),
    });

    await expect(role.validate()).rejects.toThrow();
  });

  it("should reject role_key containing invalid characters", async () => {
    const role = new Role({
      ...validRole,
      role_key: "property moderator",
    });

    await expect(role.validate()).rejects.toThrow();
  });

  it("should accept valid role_key formats", async () => {
    const validKeys = [
      "admin",
      "moderator",
      "support",
      "property_moderator",
      "service-moderator",
      "moderator123",
      "a12",
    ];

    for (const roleKey of validKeys) {
      const role = new Role({
        ...validRole,
        role_key: roleKey,
      });

      await expect(role.validate()).resolves.toBeUndefined();
    }
  });

  it("should use the expected role key constants", () => {
    expect(ROLE_KEY_MIN_LENGTH).toBe(3);
    expect(ROLE_KEY_MAX_LENGTH).toBe(50);
    expect(ROLE_KEY_PATTERN).toBeInstanceOf(RegExp);
  });

  it("should define the initial system role keys", () => {
    expect(SYSTEM_ROLE_KEYS).toEqual(["admin", "moderator", "support"]);
  });

  it("should trim role names", () => {
    const role = new Role({
      ...validRole,
      name: "  Property Moderator  ",
    });

    expect(role.name).toBe("Property Moderator");
  });

  it("should reject role names shorter than 2 characters", async () => {
    const role = new Role({
      ...validRole,
      name: "A",
    });

    await expect(role.validate()).rejects.toThrow();
  });

  it("should reject role names exceeding 100 characters", async () => {
    const role = new Role({
      ...validRole,
      name: "A".repeat(101),
    });

    await expect(role.validate()).rejects.toThrow();
  });

  it("should reject non-string role names", async () => {
    const role = new Role({
      ...validRole,
      name: {
        en: "Property Moderator",
      },
    });

    await expect(role.validate()).rejects.toThrow();
  });

  it("should allow description to be omitted", () => {
    const role = new Role({
      ...validRole,
      description: undefined,
    });

    expect(role.description).toBeNull();
  });

  it("should allow description to be null", async () => {
    const role = new Role({
      ...validRole,
      description: null,
    });

    expect(role.description).toBeNull();

    await expect(role.validate()).resolves.toBeUndefined();
  });

  it("should accept a valid description", async () => {
    const role = new Role(validRole);

    await expect(role.validate()).resolves.toBeUndefined();
  });

  it("should trim descriptions", () => {
    const role = new Role({
      ...validRole,
      description: "  Role description  ",
    });

    expect(role.description).toBe("Role description");
  });

  it("should reject descriptions exceeding 100 characters", async () => {
    const role = new Role({
      ...validRole,
      description: "A".repeat(101),
    });

    await expect(role.validate()).rejects.toThrow();
  });

  it("should reject non-string descriptions", async () => {
    const role = new Role({
      ...validRole,
      description: {
        en: "Role description",
      },
    });

    await expect(role.validate()).rejects.toThrow();
  });

  it("should default permission_ids to an empty array", () => {
    const role = new Role({
      ...validRole,
      permission_ids: undefined,
    });

    expect(role.permission_ids).toEqual([]);
  });

  it("should accept valid permission references", async () => {
    const role = new Role(validRole);

    await expect(role.validate()).resolves.toBeUndefined();

    expect(role.permission_ids).toHaveLength(2);
  });

  it("should reject duplicate permission references", async () => {
    const permissionId = new mongoose.Types.ObjectId();

    const role = new Role({
      ...validRole,
      permission_ids: [permissionId, permissionId],
    });

    await expect(role.validate()).rejects.toThrow();
  });

  it("should allow an empty permission_ids array", async () => {
    const role = new Role({
      ...validRole,
      permission_ids: [],
    });

    await expect(role.validate()).resolves.toBeUndefined();
  });

  it("should use Permission as the permission reference model", () => {
    const permissionPath = roleSchema.path("permission_ids");

    expect(permissionPath.getEmbeddedSchemaType().options.ref).toBe(
      "Permission",
    );
  });

  it("should default is_system to false", () => {
    const role = new Role({
      ...validRole,
      is_system: undefined,
    });

    expect(role.is_system).toBe(false);
  });

  it("should accept is_system true", async () => {
    const role = new Role({
      ...validRole,
      is_system: true,
    });

    await expect(role.validate()).resolves.toBeUndefined();
  });

  it("should make is_system immutable", () => {
    expect(roleSchema.path("is_system").options.immutable).toBe(true);
  });

  it("should default is_active to true", () => {
    const role = new Role({
      ...validRole,
      is_active: undefined,
    });

    expect(role.is_active).toBe(true);
  });

  it("should accept an inactive role", async () => {
    const role = new Role({
      ...validRole,
      is_active: false,
    });

    await expect(role.validate()).resolves.toBeUndefined();
  });

  it("should reject unknown role fields", () => {
    expect(
      () =>
        new Role({
          ...validRole,
          staff_id: new mongoose.Types.ObjectId(),
        }),
    ).toThrow();
  });

  it("should reject direct permissions fields", () => {
    expect(
      () =>
        new Role({
          ...validRole,
          permissions: ["manage_users"],
        }),
    ).toThrow();
  });

  it("should reject extra_permissions fields", () => {
    expect(
      () =>
        new Role({
          ...validRole,
          extra_permissions: ["manage_users"],
        }),
    ).toThrow();
  });

  it("should reject object-based localized role names", async () => {
    const role = new Role({
      ...validRole,
      name: {
        ar: "مشرف العقارات",
        en: "Property Moderator",
      },
    });

    await expect(role.validate()).rejects.toThrow();
  });

  it("should reject object-based localized descriptions", async () => {
    const role = new Role({
      ...validRole,
      description: {
        ar: "وصف الدور",
        en: "Role description",
      },
    });

    await expect(role.validate()).rejects.toThrow();
  });

  it("should enable timestamps", () => {
    expect(roleSchema.options.timestamps).toBe(true);
  });

  it("should disable versionKey", () => {
    expect(roleSchema.options.versionKey).toBe(false);
  });

  it("should use strict throw mode", () => {
    expect(roleSchema.options.strict).toBe("throw");
  });

  it("should make role_key immutable", () => {
    expect(roleSchema.path("role_key").options.immutable).toBe(true);
  });

  it("should define a unique role_key index", () => {
    const indexes = roleSchema.indexes();

    const roleKeyIndex = indexes.find(([fields]) => fields.role_key === 1);

    expect(roleKeyIndex).toBeDefined();
    expect(roleKeyIndex[1].unique).toBe(true);
  });

  it("should define the active role lookup index", () => {
    const indexes = roleSchema.indexes();

    const index = indexes.find(
      ([fields]) => fields.is_active === 1 && fields.role_key === 1,
    );

    expect(index).toBeDefined();
    expect(index[1].name).toBe("role_active_key_lookup");
  });

  it("should define the permission lookup index", () => {
    const indexes = roleSchema.indexes();

    const index = indexes.find(([fields]) => fields.permission_ids === 1);

    expect(index).toBeDefined();
    expect(index[1].name).toBe("role_permission_lookup");
  });

  it("should define name as a String path", () => {
    expect(roleSchema.path("name").instance).toBe("String");
  });

  it("should define description as a String path", () => {
    expect(roleSchema.path("description").instance).toBe("String");
  });

  it("should not define localized role text schema", () => {
    expect(roleSchema.path("name").schema).toBeUndefined();
    expect(roleSchema.path("description").schema).toBeUndefined();
  });

  it("should not define a staff_id field", () => {
    expect(roleSchema.path("staff_id")).toBeUndefined();
  });

  it("should not define a password field", () => {
    expect(roleSchema.path("password")).toBeUndefined();
  });

  it("should not define a user_id field", () => {
    expect(roleSchema.path("user_id")).toBeUndefined();
  });
});
