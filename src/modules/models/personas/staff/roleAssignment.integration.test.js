import dns from "node:dns";

import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import Role from "./role.model.js";
import RoleAssignment from "./roleAssignment.model.js";
import StaffProfile from "./staff.model.js";

import {
  connectTestDatabase,
  disconnectTestDatabase,
} from "../../../../tests/setup/testDatabase.js";

describe("RoleAssignment Model — Database Integration", () => {
  let staffId;
  let roleId;
  let userId;

  const createdStaffIds = [];
  const createdRoleIds = [];
  const createdAssignmentIds = [];

  beforeAll(async () => {
    dns.setServers(["1.1.1.1", "8.8.8.8"]);

    await connectTestDatabase();

    await StaffProfile.init();
    await Role.init();
    await RoleAssignment.init();
  });

  beforeEach(async () => {
    staffId = new mongoose.Types.ObjectId();
    roleId = new mongoose.Types.ObjectId();
    userId = new mongoose.Types.ObjectId();

    const staff = await StaffProfile.create({
      _id: staffId,
      user_id: userId,
      employee_code: `IT-${staffId.toString().slice(-8)}`,
      department: "technical",
      job_title: {
        ar: "موظف اختبار",
        en: "Test Employee",
      },
      employment_type: "full_time",
      employment_status: "active",
      hired_at: new Date("2026-01-01T00:00:00.000Z"),
    });

    const role = await Role.create({
      _id: roleId,
      role_key: `integration_${roleId.toString()}`,
      name: "Integration Role",
      permission_ids: [],
      is_system: false,
      is_active: true,
    });

    createdStaffIds.push(staff._id);
    createdRoleIds.push(role._id);
  });

  afterAll(async () => {
    if (createdAssignmentIds.length > 0) {
      await RoleAssignment.deleteMany({
        _id: { $in: createdAssignmentIds },
      });
    }

    if (createdStaffIds.length > 0) {
      await StaffProfile.deleteMany({
        _id: { $in: createdStaffIds },
      });
    }

    if (createdRoleIds.length > 0) {
      await Role.deleteMany({
        _id: { $in: createdRoleIds },
      });
    }

    await disconnectTestDatabase();
  });

  it("should enforce uniqueness only among active assignments", async () => {
    const activeAssignment = await RoleAssignment.create({
      staff_id: staffId,
      role_id: roleId,
    });

    createdAssignmentIds.push(activeAssignment._id);

    expect(activeAssignment.is_active).toBe(true);

    const historicalAssignment = await RoleAssignment.create({
      staff_id: staffId,
      role_id: roleId,
      is_active: false,
      revoked_at: new Date(activeAssignment.assigned_at.getTime() + 1000),
    });

    createdAssignmentIds.push(historicalAssignment._id);

    expect(historicalAssignment.is_active).toBe(false);

    await expect(
      RoleAssignment.create({
        staff_id: staffId,
        role_id: roleId,
      }),
    ).rejects.toMatchObject({
      code: 11000,
    });
  });

  it("should allow a new active assignment after revoking the previous one", async () => {
    const firstAssignment = await RoleAssignment.create({
      staff_id: staffId,
      role_id: roleId,
    });

    createdAssignmentIds.push(firstAssignment._id);

    const revokedAt = new Date(firstAssignment.assigned_at.getTime() + 1000);

    await RoleAssignment.updateOne(
      { _id: firstAssignment._id },
      {
        $set: {
          is_active: false,
          revoked_at: revokedAt,
        },
      },
    );

    const newAssignment = await RoleAssignment.create({
      staff_id: staffId,
      role_id: roleId,
    });

    createdAssignmentIds.push(newAssignment._id);

    expect(newAssignment.is_active).toBe(true);

    const assignments = await RoleAssignment.find({
      staff_id: staffId,
      role_id: roleId,
    }).sort({ assigned_at: 1 });

    expect(assignments).toHaveLength(2);

    expect(
      assignments.filter((assignment) => assignment.is_active),
    ).toHaveLength(1);

    expect(
      assignments.filter((assignment) => !assignment.is_active),
    ).toHaveLength(1);
  });
});
