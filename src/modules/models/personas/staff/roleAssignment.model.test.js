import mongoose from "mongoose";
import { describe, expect, it } from "vitest";

import RoleAssignment, {
  roleAssignmentSchema,
} from "./roleAssignment.model.js";

const VALID_STAFF_ID = new mongoose.Types.ObjectId("650000000000000000000001");

const VALID_ROLE_ID = new mongoose.Types.ObjectId("650000000000000000000002");

const VALID_ASSIGNING_STAFF_ID = new mongoose.Types.ObjectId(
  "650000000000000000000003",
);

const VALID_REVOKING_STAFF_ID = new mongoose.Types.ObjectId(
  "650000000000000000000004",
);

const ASSIGNED_AT = new Date("2026-12-10T10:00:00.000Z");
const REVOKED_AT = new Date("2026-12-11T10:00:00.000Z");

const createValidAssignment = (overrides = {}) => {
  return new RoleAssignment({
    staff_id: VALID_STAFF_ID,
    role_id: VALID_ROLE_ID,
    assigned_at: ASSIGNED_AT,
    ...overrides,
  });
};

describe("RoleAssignment Model", () => {
  describe("Model Registration", () => {
    it("should register the RoleAssignment model", () => {
      expect(RoleAssignment).toBeDefined();
      expect(RoleAssignment.modelName).toBe("RoleAssignment");
    });

    it("should export the roleAssignmentSchema", () => {
      expect(roleAssignmentSchema).toBeDefined();
      expect(roleAssignmentSchema).toBeInstanceOf(mongoose.Schema);
    });

    it("should use strict throw mode", () => {
      expect(roleAssignmentSchema.options.strict).toBe("throw");
    });

    it("should enable timestamps", () => {
      expect(roleAssignmentSchema.options.timestamps).toBe(true);
    });

    it("should disable versionKey", () => {
      expect(roleAssignmentSchema.options.versionKey).toBe(false);
    });
  });

  describe("staff_id Field", () => {
    const path = roleAssignmentSchema.path("staff_id");

    it("should define staff_id as an ObjectId reference to StaffProfile", () => {
      expect(path.instance).toBe("ObjectId");
      expect(path.options.ref).toBe("StaffProfile");
    });

    it("should require staff_id", () => {
      expect(path.isRequired).toBe(true);
    });

    it("should make staff_id immutable", () => {
      expect(path.options.immutable).toBe(true);
    });

    it("should reject an assignment without staff_id", async () => {
      const assignment = createValidAssignment({
        staff_id: undefined,
      });

      await expect(assignment.validate()).rejects.toThrow(
        mongoose.Error.ValidationError,
      );
    });
  });

  describe("role_id Field", () => {
    const path = roleAssignmentSchema.path("role_id");

    it("should define role_id as an ObjectId reference to Role", () => {
      expect(path.instance).toBe("ObjectId");
      expect(path.options.ref).toBe("Role");
    });

    it("should require role_id", () => {
      expect(path.isRequired).toBe(true);
    });

    it("should make role_id immutable", () => {
      expect(path.options.immutable).toBe(true);
    });

    it("should reject an assignment without role_id", async () => {
      const assignment = createValidAssignment({
        role_id: undefined,
      });

      await expect(assignment.validate()).rejects.toThrow(
        mongoose.Error.ValidationError,
      );
    });
  });

  describe("assigned_by_staff_id Field", () => {
    const path = roleAssignmentSchema.path("assigned_by_staff_id");

    it("should define assigned_by_staff_id as an ObjectId reference to StaffProfile", () => {
      expect(path.instance).toBe("ObjectId");
      expect(path.options.ref).toBe("StaffProfile");
    });

    it("should default assigned_by_staff_id to null", () => {
      const assignment = createValidAssignment();

      expect(assignment.assigned_by_staff_id).toBeNull();
    });

    it("should make assigned_by_staff_id immutable", () => {
      expect(path.options.immutable).toBe(true);
    });

    it("should accept a valid assigning staff ID", async () => {
      const assignment = createValidAssignment({
        assigned_by_staff_id: VALID_ASSIGNING_STAFF_ID,
      });

      await expect(assignment.validate()).resolves.toBeUndefined();

      expect(assignment.assigned_by_staff_id).toEqual(VALID_ASSIGNING_STAFF_ID);
    });
  });

  describe("assigned_at Field", () => {
    const path = roleAssignmentSchema.path("assigned_at");

    it("should define assigned_at as a Date", () => {
      expect(path.instance).toBe("Date");
    });

    it("should require assigned_at", () => {
      expect(path.isRequired).toBe(true);
    });

    it("should default assigned_at to the current date", () => {
      const beforeCreation = new Date();
      const assignment = new RoleAssignment({
        staff_id: VALID_STAFF_ID,
        role_id: VALID_ROLE_ID,
      });
      const afterCreation = new Date();

      expect(assignment.assigned_at).toBeInstanceOf(Date);
      expect(assignment.assigned_at.getTime()).toBeGreaterThanOrEqual(
        beforeCreation.getTime(),
      );
      expect(assignment.assigned_at.getTime()).toBeLessThanOrEqual(
        afterCreation.getTime(),
      );
    });

    it("should make assigned_at immutable", () => {
      expect(path.options.immutable).toBe(true);
    });
  });

  describe("is_active Field", () => {
    const path = roleAssignmentSchema.path("is_active");

    it("should define is_active as a Boolean", () => {
      expect(path.instance).toBe("Boolean");
    });

    it("should default is_active to true", () => {
      const assignment = createValidAssignment();

      expect(assignment.is_active).toBe(true);
    });

    it("should accept false as an inactive status value", async () => {
      const assignment = createValidAssignment({
        is_active: false,
        revoked_at: REVOKED_AT,
      });

      await expect(assignment.validate()).resolves.toBeUndefined();

      expect(assignment.is_active).toBe(false);
    });
  });

  describe("revoked_at Field", () => {
    const path = roleAssignmentSchema.path("revoked_at");

    it("should define revoked_at as a Date", () => {
      expect(path.instance).toBe("Date");
    });

    it("should default revoked_at to null", () => {
      const assignment = createValidAssignment();

      expect(assignment.revoked_at).toBeNull();
    });

    it("should accept a valid revocation date", async () => {
      const assignment = createValidAssignment({
        is_active: false,
        revoked_at: REVOKED_AT,
      });

      await expect(assignment.validate()).resolves.toBeUndefined();

      expect(assignment.revoked_at).toEqual(REVOKED_AT);
    });
  });

  describe("revoked_by_staff_id Field", () => {
    const path = roleAssignmentSchema.path("revoked_by_staff_id");

    it("should define revoked_by_staff_id as an ObjectId reference to StaffProfile", () => {
      expect(path.instance).toBe("ObjectId");
      expect(path.options.ref).toBe("StaffProfile");
    });

    it("should default revoked_by_staff_id to null", () => {
      const assignment = createValidAssignment();

      expect(assignment.revoked_by_staff_id).toBeNull();
    });

    it("should accept a valid revoking staff ID", async () => {
      const assignment = createValidAssignment({
        is_active: false,
        revoked_at: REVOKED_AT,
        revoked_by_staff_id: VALID_REVOKING_STAFF_ID,
      });

      await expect(assignment.validate()).resolves.toBeUndefined();

      expect(assignment.revoked_by_staff_id).toEqual(VALID_REVOKING_STAFF_ID);
    });
  });

  describe("revocation_reason Field", () => {
    const path = roleAssignmentSchema.path("revocation_reason");

    it("should define revocation_reason as a String", () => {
      expect(path.instance).toBe("String");
    });

    it("should default revocation_reason to null", () => {
      const assignment = createValidAssignment();

      expect(assignment.revocation_reason).toBeNull();
    });

    it("should trim revocation_reason", async () => {
      const assignment = createValidAssignment({
        is_active: false,
        revoked_at: REVOKED_AT,
        revocation_reason: "  Role change  ",
      });

      await assignment.validate();

      expect(assignment.revocation_reason).toBe("Role change");
    });

    it("should enforce the maximum revocation reason length", async () => {
      const assignment = createValidAssignment({
        is_active: false,
        revoked_at: REVOKED_AT,
        revocation_reason: "A".repeat(1001),
      });

      await expect(assignment.validate()).rejects.toThrow(
        mongoose.Error.ValidationError,
      );
    });

    it("should accept a revocation reason of exactly 1000 characters", async () => {
      const assignment = createValidAssignment({
        is_active: false,
        revoked_at: REVOKED_AT,
        revocation_reason: "A".repeat(1000),
      });

      await expect(assignment.validate()).resolves.toBeUndefined();
    });
  });

  describe("Default Values", () => {
    it("should initialize all expected default values", () => {
      const assignment = createValidAssignment();

      expect(assignment.assigned_by_staff_id).toBeNull();
      expect(assignment.is_active).toBe(true);
      expect(assignment.revoked_at).toBeNull();
      expect(assignment.revoked_by_staff_id).toBeNull();
      expect(assignment.revocation_reason).toBeNull();
    });

    it("should allow a valid active assignment without revocation metadata", async () => {
      const assignment = createValidAssignment();

      await expect(assignment.validate()).resolves.toBeUndefined();
    });
  });

  describe("Cross-field Validation", () => {
    it("should reject an active assignment with revoked_at", async () => {
      const assignment = createValidAssignment({
        revoked_at: REVOKED_AT,
      });

      await expect(assignment.validate()).rejects.toThrow(
        mongoose.Error.ValidationError,
      );
    });

    it("should reject an active assignment with revoked_by_staff_id", async () => {
      const assignment = createValidAssignment({
        revoked_by_staff_id: VALID_REVOKING_STAFF_ID,
      });

      await expect(assignment.validate()).rejects.toThrow(
        mongoose.Error.ValidationError,
      );
    });

    it("should reject an active assignment with revocation_reason", async () => {
      const assignment = createValidAssignment({
        revocation_reason: "Role change",
      });

      await expect(assignment.validate()).rejects.toThrow(
        mongoose.Error.ValidationError,
      );
    });

    it("should reject an inactive assignment without revoked_at", async () => {
      const assignment = createValidAssignment({
        is_active: false,
      });

      await expect(assignment.validate()).rejects.toThrow(
        mongoose.Error.ValidationError,
      );
    });

    it("should reject a revocation date earlier than assigned_at", async () => {
      const assignment = createValidAssignment({
        is_active: false,
        revoked_at: new Date("2026-12-09T10:00:00.000Z"),
      });

      await expect(assignment.validate()).rejects.toThrow(
        mongoose.Error.ValidationError,
      );
    });

    it("should accept a revocation date equal to assigned_at", async () => {
      const assignment = createValidAssignment({
        is_active: false,
        revoked_at: ASSIGNED_AT,
      });

      await expect(assignment.validate()).resolves.toBeUndefined();
    });

    it("should accept a valid revoked assignment with complete metadata", async () => {
      const assignment = createValidAssignment({
        is_active: false,
        revoked_at: REVOKED_AT,
        revoked_by_staff_id: VALID_REVOKING_STAFF_ID,
        revocation_reason: "Role change",
      });

      await expect(assignment.validate()).resolves.toBeUndefined();
    });
  });

  describe("Strict Mode", () => {
    it("should reject unknown fields", () => {
      expect(() => {
        createValidAssignment({
          unknown_field: "not allowed",
        });
      }).toThrow();
    });

    it("should not contain role or permission fields outside the assignment reference", () => {
      expect(roleAssignmentSchema.path("role")).toBeUndefined();
      expect(roleAssignmentSchema.path("permission_ids")).toBeUndefined();
      expect(roleAssignmentSchema.path("permissions")).toBeUndefined();
    });
  });

  describe("Indexes", () => {
    const indexes = roleAssignmentSchema.indexes();

    it("should define the active assignment unique index", () => {
      const index = indexes.find(
        ([fields, options]) => options.name === "role_assignment_active_unique",
      );

      expect(index).toBeDefined();
      expect(index[0]).toEqual({
        staff_id: 1,
        role_id: 1,
      });
    });

    it("should make the active assignment index unique", () => {
      const index = indexes.find(
        ([fields, options]) => options.name === "role_assignment_active_unique",
      );

      expect(index[1].unique).toBe(true);
    });

    it("should use a partial filter for active assignments only", () => {
      const index = indexes.find(
        ([fields, options]) => options.name === "role_assignment_active_unique",
      );

      expect(index[1].partialFilterExpression).toEqual({
        is_active: true,
      });
    });

    it("should define the staff history lookup index", () => {
      const index = indexes.find(
        ([fields, options]) =>
          options.name === "role_assignment_staff_history_lookup",
      );

      expect(index).toBeDefined();
      expect(index[0]).toEqual({
        staff_id: 1,
        is_active: 1,
        assigned_at: -1,
      });
    });

    it("should define the role lookup index", () => {
      const index = indexes.find(
        ([fields, options]) => options.name === "role_assignment_role_lookup",
      );

      expect(index).toBeDefined();
      expect(index[0]).toEqual({
        role_id: 1,
        is_active: 1,
      });
    });
  });
});
