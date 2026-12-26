
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
} from "vitest";

import mongoose from "mongoose";

import {
  connectTestDatabase,
  disconnectTestDatabase,
} from "../tests/setup/testDatabase.js";

import Permission from "../modules/models/personas/staff/permission.model.js";

import initializeSystemPermissions from "./initializeSystemPermissions.js";

const testPermissions = [
  {
    permission_key: "test_system_init.view",
    name: "View Test Records",
    description: "Allows viewing test records.",
    module: "test_system_init",
  },
  {
    permission_key: "test_system_init.review",
    name: "Review Test Records",
    description: "Allows reviewing test records.",
    module: "test_system_init",
  },
];

describe("System Permissions Initialization Integration", () => {
  beforeAll(async () => {
    await connectTestDatabase();
  }, 20000);

  afterEach(async () => {
    await Permission.deleteMany({
      permission_key: {
        $in: testPermissions.map((item) => item.permission_key),
      },
    });
  }, 30000);

  afterAll(async () => {
    await disconnectTestDatabase();
  });

  it("should create missing system permissions", async () => {
    const result = await initializeSystemPermissions(testPermissions);

    expect(result.created).toHaveLength(2);
    expect(result.existing).toHaveLength(0);

    const permissions = await Permission.find({
      permission_key: {
        $in: testPermissions.map((item) => item.permission_key),
      },
    });

    expect(permissions).toHaveLength(2);
  });

  it("should not create duplicate permissions on repeated initialization", async () => {
    await initializeSystemPermissions(testPermissions);

    const secondResult =
      await initializeSystemPermissions(testPermissions);

    expect(secondResult.created).toHaveLength(0);
    expect(secondResult.existing).toHaveLength(2);

    const count = await Permission.countDocuments({
      permission_key: {
        $in: testPermissions.map((item) => item.permission_key),
      },
    });

    expect(count).toBe(2);
  });

  it("should preserve existing permission status and editable details", async () => {
    const original = await Permission.create({
      ...testPermissions[0],
      name: "Custom Existing Name",
      is_active: false,
    });

    const result = await initializeSystemPermissions(testPermissions);

    const permission = await Permission.findById(original._id);

    expect(result.created).toHaveLength(1);
    expect(result.existing).toContain(
      testPermissions[0].permission_key,
    );

    expect(permission.name).toBe("Custom Existing Name");
    expect(permission.is_active).toBe(false);
  });
});
