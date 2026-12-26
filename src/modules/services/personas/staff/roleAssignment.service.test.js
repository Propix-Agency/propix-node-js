import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  staffFindById,
  roleFindById,
  assignmentFindOne,
  assignmentCreate,
  assignmentFindById,
  assignmentFindOneAndUpdate,
  assignmentFind,
  assignmentCountDocuments,
} = vi.hoisted(() => ({
  staffFindById: vi.fn(),
  roleFindById: vi.fn(),
  assignmentFindOne: vi.fn(),
  assignmentCreate: vi.fn(),
  assignmentFindById: vi.fn(),
  assignmentFindOneAndUpdate: vi.fn(),
  assignmentFind: vi.fn(),
  assignmentCountDocuments: vi.fn(),
}));

vi.mock("../../../models/personas/staff/staff.model.js", () => ({
  default: {
    findById: staffFindById,
  },
}));

vi.mock("../../../models/personas/staff/role.model.js", () => ({
  default: {
    findById: roleFindById,
  },
}));

vi.mock("../../../models/personas/staff/roleAssignment.model.js", () => ({
  default: {
    findOne: assignmentFindOne,
    create: assignmentCreate,
    findById: assignmentFindById,
    findOneAndUpdate: assignmentFindOneAndUpdate,
    find: assignmentFind,
    countDocuments: assignmentCountDocuments,
  },
}));

import {
  assignRole,
  getRoleStaff,
  getStaffRoles,
  listRoleAssignments,
  revokeRole,
  revokeRoleBySystem,
} from "./roleAssignment.service.js";

const STAFF_ID = "650000000000000000000001";
const SECOND_STAFF_ID = "650000000000000000000002";
const ASSIGNING_STAFF_ID = "650000000000000000000003";
const ROLE_ID = "650000000000000000000004";
const ASSIGNMENT_ID = "650000000000000000000005";

const createStaff = (overrides = {}) => ({
  _id: STAFF_ID,
  employment_status: "active",
  ...overrides,
});

const createRole = (overrides = {}) => ({
  _id: ROLE_ID,
  is_active: true,
  ...overrides,
});

const createAssignment = (overrides = {}) => ({
  _id: ASSIGNMENT_ID,
  staff_id: STAFF_ID,
  role_id: ROLE_ID,
  assigned_by_staff_id: ASSIGNING_STAFF_ID,
  assigned_at: new Date("2026-01-01T10:00:00.000Z"),
  is_active: true,
  revoked_at: null,
  revoked_by_staff_id: null,
  revocation_reason: null,
  ...overrides,
});

const createQueryChain = (result) => {
  const chain = {
    populate: vi.fn(),
    sort: vi.fn(),
    skip: vi.fn(),
    limit: vi.fn(),
    then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
  };

  chain.populate.mockReturnValue(chain);
  chain.sort.mockReturnValue(chain);
  chain.skip.mockReturnValue(chain);
  chain.limit.mockReturnValue(chain);

  return chain;
};

const expectAppError = async (promise, status, code) => {
  await expect(promise).rejects.toMatchObject({
    statusCode: status,
    code,
  });
};

beforeEach(() => {
  vi.clearAllMocks();

  staffFindById.mockImplementation(async (staffId) =>
    createStaff({
      _id: staffId,
    }),
  );

  roleFindById.mockImplementation(async (roleId) =>
    createRole({
      _id: roleId,
    }),
  );

  assignmentFindOne.mockResolvedValue(null);
  assignmentCreate.mockResolvedValue(createAssignment());

  assignmentFindById.mockResolvedValue(createAssignment());

  assignmentFindOneAndUpdate.mockResolvedValue(
    createAssignment({
      is_active: false,
      revoked_at: new Date(),
    }),
  );

  assignmentFind.mockImplementation(() => createQueryChain([]));

  assignmentCountDocuments.mockResolvedValue(0);
});

// -----------------------------------------------------------------------------
// assignRole
// -----------------------------------------------------------------------------

describe("assignRole", () => {
  it("should reject null assignment data", async () => {
    await expectAppError(assignRole(null), 400, "INVALID_INPUT");

    expect(staffFindById).not.toHaveBeenCalled();
  });

  it("should assign an active role to an active staff member", async () => {
    const assignment = createAssignment();

    assignmentCreate.mockResolvedValue(assignment);

    const result = await assignRole({
      staff_id: STAFF_ID,
      role_id: ROLE_ID,
      assigned_by_staff_id: ASSIGNING_STAFF_ID,
    });

    expect(result).toBe(assignment);

    expect(staffFindById).toHaveBeenCalledTimes(2);

    expect(staffFindById).toHaveBeenNthCalledWith(1, STAFF_ID);

    expect(staffFindById).toHaveBeenNthCalledWith(2, ASSIGNING_STAFF_ID);

    expect(roleFindById).toHaveBeenCalledWith(ROLE_ID);

    expect(assignmentFindOne).toHaveBeenCalledWith({
      staff_id: STAFF_ID,
      role_id: ROLE_ID,
      is_active: true,
    });

    expect(assignmentCreate).toHaveBeenCalledWith({
      staff_id: STAFF_ID,
      role_id: ROLE_ID,
      assigned_by_staff_id: ASSIGNING_STAFF_ID,
    });
  });

  it("should allow a trusted system assignment when assigned_by_staff_id is omitted", async () => {
    const assignment = createAssignment({
      assigned_by_staff_id: null,
    });

    assignmentCreate.mockResolvedValueOnce(assignment);

    const result = await assignRole({
      staff_id: STAFF_ID,
      role_id: ROLE_ID,
    });

    expect(result).toBe(assignment);
    expect(staffFindById).toHaveBeenCalledTimes(1);

    expect(assignmentCreate).toHaveBeenCalledWith({
      staff_id: STAFF_ID,
      role_id: ROLE_ID,
      assigned_by_staff_id: null,
    });
  });

  it("should allow a trusted system assignment when assigned_by_staff_id is null", async () => {
    const assignment = createAssignment({
      assigned_by_staff_id: null,
    });

    assignmentCreate.mockResolvedValueOnce(assignment);

    const result = await assignRole({
      staff_id: STAFF_ID,
      role_id: ROLE_ID,
      assigned_by_staff_id: null,
    });

    expect(result).toBe(assignment);
    expect(staffFindById).toHaveBeenCalledTimes(1);

    expect(assignmentCreate).toHaveBeenCalledWith({
      staff_id: STAFF_ID,
      role_id: ROLE_ID,
      assigned_by_staff_id: null,
    });
  });

  it("should reject an invalid staff ID", async () => {
    await expectAppError(
      assignRole({
        staff_id: "invalid",
        role_id: ROLE_ID,
        assigned_by_staff_id: ASSIGNING_STAFF_ID,
      }),
      400,
      "INVALID_OBJECT_ID",
    );

    expect(staffFindById).not.toHaveBeenCalled();
  });

  it("should reject an invalid role ID", async () => {
    await expectAppError(
      assignRole({
        staff_id: STAFF_ID,
        role_id: "invalid",
        assigned_by_staff_id: ASSIGNING_STAFF_ID,
      }),
      400,
      "INVALID_OBJECT_ID",
    );

    expect(roleFindById).not.toHaveBeenCalled();
  });

  it("should reject an invalid assigning staff ID", async () => {
    await expectAppError(
      assignRole({
        staff_id: STAFF_ID,
        role_id: ROLE_ID,
        assigned_by_staff_id: "invalid",
      }),
      400,
      "INVALID_OBJECT_ID",
    );
  });

  it("should reject when the target staff member does not exist", async () => {
    staffFindById.mockResolvedValueOnce(null);

    await expectAppError(
      assignRole({
        staff_id: STAFF_ID,
        role_id: ROLE_ID,
        assigned_by_staff_id: ASSIGNING_STAFF_ID,
      }),
      404,
      "STAFF_NOT_FOUND",
    );

    expect(roleFindById).not.toHaveBeenCalled();
  });

  it("should reject when the target staff member is inactive", async () => {
    staffFindById.mockResolvedValueOnce(
      createStaff({
        employment_status: "terminated",
      }),
    );

    await expectAppError(
      assignRole({
        staff_id: STAFF_ID,
        role_id: ROLE_ID,
        assigned_by_staff_id: ASSIGNING_STAFF_ID,
      }),
      409,
      "STAFF_NOT_ACTIVE",
    );

    expect(roleFindById).not.toHaveBeenCalled();
  });

  it("should reject when the role does not exist", async () => {
    roleFindById.mockResolvedValueOnce(null);

    await expectAppError(
      assignRole({
        staff_id: STAFF_ID,
        role_id: ROLE_ID,
        assigned_by_staff_id: ASSIGNING_STAFF_ID,
      }),
      404,
      "ROLE_NOT_FOUND",
    );

    expect(assignmentCreate).not.toHaveBeenCalled();
  });

  it("should reject when the role is inactive", async () => {
    roleFindById.mockResolvedValueOnce(
      createRole({
        is_active: false,
      }),
    );

    await expectAppError(
      assignRole({
        staff_id: STAFF_ID,
        role_id: ROLE_ID,
        assigned_by_staff_id: ASSIGNING_STAFF_ID,
      }),
      409,
      "ROLE_NOT_ACTIVE",
    );

    expect(assignmentCreate).not.toHaveBeenCalled();
  });

  it("should reject when the assigning staff member does not exist", async () => {
    staffFindById
      .mockResolvedValueOnce(createStaff())
      .mockResolvedValueOnce(null);

    await expectAppError(
      assignRole({
        staff_id: STAFF_ID,
        role_id: ROLE_ID,
        assigned_by_staff_id: ASSIGNING_STAFF_ID,
      }),
      404,
      "STAFF_NOT_FOUND",
    );

    expect(assignmentCreate).not.toHaveBeenCalled();
  });

  it("should reject when the assigning staff member is inactive", async () => {
    staffFindById.mockResolvedValueOnce(createStaff()).mockResolvedValueOnce(
      createStaff({
        _id: ASSIGNING_STAFF_ID,
        employment_status: "terminated",
      }),
    );

    await expectAppError(
      assignRole({
        staff_id: STAFF_ID,
        role_id: ROLE_ID,
        assigned_by_staff_id: ASSIGNING_STAFF_ID,
      }),
      409,
      "STAFF_NOT_ACTIVE",
    );

    expect(assignmentCreate).not.toHaveBeenCalled();
  });

  it("should reject when the role is already assigned", async () => {
    assignmentFindOne.mockResolvedValueOnce(createAssignment());

    await expectAppError(
      assignRole({
        staff_id: STAFF_ID,
        role_id: ROLE_ID,
        assigned_by_staff_id: ASSIGNING_STAFF_ID,
      }),
      409,
      "ROLE_ALREADY_ASSIGNED",
    );

    expect(assignmentCreate).not.toHaveBeenCalled();
  });

  it("should translate duplicate key errors into a conflict error", async () => {
    assignmentCreate.mockRejectedValueOnce({
      code: 11000,
    });

    await expectAppError(
      assignRole({
        staff_id: STAFF_ID,
        role_id: ROLE_ID,
        assigned_by_staff_id: ASSIGNING_STAFF_ID,
      }),
      409,
      "ROLE_ALREADY_ASSIGNED",
    );
  });

  it("should propagate unexpected database errors", async () => {
    const databaseError = new Error("Database unavailable");

    assignmentCreate.mockRejectedValueOnce(databaseError);

    await expect(
      assignRole({
        staff_id: STAFF_ID,
        role_id: ROLE_ID,
        assigned_by_staff_id: ASSIGNING_STAFF_ID,
      }),
    ).rejects.toBe(databaseError);
  });
});

// -----------------------------------------------------------------------------
// revokeRole
// -----------------------------------------------------------------------------

describe("revokeRole", () => {
  it("should reject null revocation data", async () => {
    await expectAppError(revokeRole(null), 400, "INVALID_INPUT");

    expect(staffFindById).not.toHaveBeenCalled();
  });

  it("should revoke an active role assignment", async () => {
    const revokedAssignment = createAssignment({
      is_active: false,
      revoked_at: new Date(),
      revoked_by_staff_id: ASSIGNING_STAFF_ID,
      revocation_reason: "No longer required",
    });

    assignmentFindOneAndUpdate.mockResolvedValueOnce(revokedAssignment);

    const result = await revokeRole({
      role_assignment_id: ASSIGNMENT_ID,
      revoked_by_staff_id: ASSIGNING_STAFF_ID,
      revocation_reason: "No longer required",
    });

    expect(result).toBe(revokedAssignment);

    expect(assignmentFindOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        _id: ASSIGNMENT_ID,
        is_active: true,
        assigned_at: {
          $lte: expect.any(Date),
        },
      }),
      {
        $set: expect.objectContaining({
          is_active: false,
          revoked_by_staff_id: ASSIGNING_STAFF_ID,
          revocation_reason: "No longer required",
          revoked_at: expect.any(Date),
        }),
      },
      {
        returnDocument: "after",
        runValidators: true,
      },
    );
  });

  it("should trim the revocation reason", async () => {
    await revokeRole({
      role_assignment_id: ASSIGNMENT_ID,
      revoked_by_staff_id: ASSIGNING_STAFF_ID,
      revocation_reason: "  Policy change  ",
    });

    expect(
      assignmentFindOneAndUpdate.mock.calls[0][1].$set.revocation_reason,
    ).toBe("Policy change");
  });

  it("should convert an empty revocation reason into null", async () => {
    await revokeRole({
      role_assignment_id: ASSIGNMENT_ID,
      revoked_by_staff_id: ASSIGNING_STAFF_ID,
      revocation_reason: "   ",
    });

    expect(
      assignmentFindOneAndUpdate.mock.calls[0][1].$set.revocation_reason,
    ).toBeNull();
  });

  it("should allow a null revocation reason", async () => {
    await revokeRole({
      role_assignment_id: ASSIGNMENT_ID,
      revoked_by_staff_id: ASSIGNING_STAFF_ID,
      revocation_reason: null,
    });

    expect(assignmentFindOneAndUpdate).toHaveBeenCalled();
  });

  it("should reject an invalid assignment ID", async () => {
    await expectAppError(
      revokeRole({
        role_assignment_id: "invalid",
        revoked_by_staff_id: ASSIGNING_STAFF_ID,
      }),
      400,
      "INVALID_OBJECT_ID",
    );

    expect(assignmentFindById).not.toHaveBeenCalled();
  });

  it("should reject an invalid revoking staff ID", async () => {
    await expectAppError(
      revokeRole({
        role_assignment_id: ASSIGNMENT_ID,
        revoked_by_staff_id: "invalid",
      }),
      400,
      "INVALID_OBJECT_ID",
    );
  });

  it("should reject a non-string revocation reason", async () => {
    await expectAppError(
      revokeRole({
        role_assignment_id: ASSIGNMENT_ID,
        revoked_by_staff_id: ASSIGNING_STAFF_ID,
        revocation_reason: 123,
      }),
      400,
      "INVALID_REVOCATION_REASON",
    );

    expect(assignmentFindById).not.toHaveBeenCalled();
  });

  it("should reject a revocation reason longer than 1000 characters", async () => {
    await expectAppError(
      revokeRole({
        role_assignment_id: ASSIGNMENT_ID,
        revoked_by_staff_id: ASSIGNING_STAFF_ID,
        revocation_reason: "a".repeat(1001),
      }),
      400,
      "INVALID_REVOCATION_REASON",
    );

    expect(assignmentFindById).not.toHaveBeenCalled();
  });

  it("should accept a revocation reason containing exactly 1000 characters", async () => {
    await revokeRole({
      role_assignment_id: ASSIGNMENT_ID,
      revoked_by_staff_id: ASSIGNING_STAFF_ID,
      revocation_reason: "a".repeat(1000),
    });

    expect(assignmentFindOneAndUpdate).toHaveBeenCalled();
  });

  it("should reject when the revoking staff member does not exist", async () => {
    staffFindById.mockResolvedValueOnce(null);

    await expectAppError(
      revokeRole({
        role_assignment_id: ASSIGNMENT_ID,
        revoked_by_staff_id: ASSIGNING_STAFF_ID,
      }),
      404,
      "STAFF_NOT_FOUND",
    );

    expect(assignmentFindById).not.toHaveBeenCalled();
  });

  it("should reject when the revoking staff member is inactive", async () => {
    staffFindById.mockResolvedValueOnce(
      createStaff({
        employment_status: "terminated",
      }),
    );

    await expectAppError(
      revokeRole({
        role_assignment_id: ASSIGNMENT_ID,
        revoked_by_staff_id: ASSIGNING_STAFF_ID,
      }),
      409,
      "STAFF_NOT_ACTIVE",
    );

    expect(assignmentFindById).not.toHaveBeenCalled();
  });

  it("should reject when the assignment does not exist", async () => {
    assignmentFindById.mockResolvedValueOnce(null);

    await expectAppError(
      revokeRole({
        role_assignment_id: ASSIGNMENT_ID,
        revoked_by_staff_id: ASSIGNING_STAFF_ID,
      }),
      404,
      "ROLE_ASSIGNMENT_NOT_FOUND",
    );

    expect(assignmentFindOneAndUpdate).not.toHaveBeenCalled();
  });

  it("should reject an assignment that has already been revoked", async () => {
    assignmentFindById.mockResolvedValueOnce(
      createAssignment({
        is_active: false,
        revoked_at: new Date(),
      }),
    );

    await expectAppError(
      revokeRole({
        role_assignment_id: ASSIGNMENT_ID,
        revoked_by_staff_id: ASSIGNING_STAFF_ID,
      }),
      409,
      "ROLE_ASSIGNMENT_ALREADY_REVOKED",
    );

    expect(assignmentFindOneAndUpdate).not.toHaveBeenCalled();
  });

  it("should reject when the assignment date is later than the current date", async () => {
    assignmentFindById.mockResolvedValueOnce(
      createAssignment({
        assigned_at: new Date(Date.now() + 60_000),
      }),
    );

    await expectAppError(
      revokeRole({
        role_assignment_id: ASSIGNMENT_ID,
        revoked_by_staff_id: ASSIGNING_STAFF_ID,
      }),
      409,
      "INVALID_REVOCATION_DATE",
    );

    expect(assignmentFindOneAndUpdate).not.toHaveBeenCalled();
  });

  it("should handle a concurrent revocation by another request", async () => {
    assignmentFindOneAndUpdate.mockResolvedValueOnce(null);

    assignmentFindById
      .mockResolvedValueOnce(createAssignment())
      .mockResolvedValueOnce(
        createAssignment({
          is_active: false,
          revoked_at: new Date(),
        }),
      );

    await expectAppError(
      revokeRole({
        role_assignment_id: ASSIGNMENT_ID,
        revoked_by_staff_id: ASSIGNING_STAFF_ID,
      }),
      409,
      "ROLE_ASSIGNMENT_ALREADY_REVOKED",
    );

    expect(assignmentFindById).toHaveBeenCalledTimes(2);
  });

  it("should handle an assignment removed during the revocation operation", async () => {
    assignmentFindOneAndUpdate.mockResolvedValueOnce(null);

    assignmentFindById
      .mockResolvedValueOnce(createAssignment())
      .mockResolvedValueOnce(null);

    await expectAppError(
      revokeRole({
        role_assignment_id: ASSIGNMENT_ID,
        revoked_by_staff_id: ASSIGNING_STAFF_ID,
      }),
      404,
      "ROLE_ASSIGNMENT_NOT_FOUND",
    );
  });

  it("should return a conflict when the conditional update fails unexpectedly", async () => {
    assignmentFindOneAndUpdate.mockResolvedValueOnce(null);

    assignmentFindById
      .mockResolvedValueOnce(createAssignment())
      .mockResolvedValueOnce(createAssignment());

    await expectAppError(
      revokeRole({
        role_assignment_id: ASSIGNMENT_ID,
        revoked_by_staff_id: ASSIGNING_STAFF_ID,
      }),
      409,
      "ROLE_ASSIGNMENT_REVOCATION_CONFLICT",
    );
  });

  it("should reject a revocation reason longer than 1000 characters", async () => {
    await expectAppError(
      revokeRoleBySystem({
        role_assignment_id: ASSIGNMENT_ID,
        revocation_reason: "a".repeat(1001),
      }),
      400,
      "INVALID_REVOCATION_REASON",
    );

    expect(assignmentFindById).not.toHaveBeenCalled();
  });

  it("should accept a revocation reason containing exactly 1000 characters", async () => {
    await revokeRoleBySystem({
      role_assignment_id: ASSIGNMENT_ID,
      revocation_reason: "a".repeat(1000),
    });

    expect(
      assignmentFindOneAndUpdate.mock.calls[0][1].$set.revocation_reason,
    ).toBe("a".repeat(1000));
  });
});

// -----------------------------------------------------------------------------
// revokeRoleBySystem
// -----------------------------------------------------------------------------

describe("revokeRoleBySystem", () => {
  it("should revoke an active role assignment without a staff performer", async () => {
    const revokedAssignment = createAssignment({
      is_active: false,
      revoked_at: new Date(),
      revoked_by_staff_id: null,
      revocation_reason: null,
    });

    assignmentFindOneAndUpdate.mockResolvedValueOnce(revokedAssignment);

    const result = await revokeRoleBySystem({
      role_assignment_id: ASSIGNMENT_ID,
    });

    expect(result).toBe(revokedAssignment);

    expect(staffFindById).not.toHaveBeenCalled();

    expect(assignmentFindOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        _id: ASSIGNMENT_ID,
        is_active: true,
        assigned_at: {
          $lte: expect.any(Date),
        },
      }),
      {
        $set: expect.objectContaining({
          is_active: false,
          revoked_at: expect.any(Date),
          revoked_by_staff_id: null,
          revocation_reason: null,
        }),
      },
      {
        returnDocument: "after",
        runValidators: true,
      },
    );
  });

  it("should save the provided revocation reason", async () => {
    await revokeRoleBySystem({
      role_assignment_id: ASSIGNMENT_ID,
      revocation_reason: "  System policy update  ",
    });

    expect(assignmentFindOneAndUpdate.mock.calls[0][1].$set).toEqual(
      expect.objectContaining({
        revoked_by_staff_id: null,
        revocation_reason: "System policy update",
      }),
    );

    expect(staffFindById).not.toHaveBeenCalled();
  });

  it("should allow a null revocation reason", async () => {
    await revokeRoleBySystem({
      role_assignment_id: ASSIGNMENT_ID,
      revocation_reason: null,
    });

    expect(
      assignmentFindOneAndUpdate.mock.calls[0][1].$set.revocation_reason,
    ).toBeNull();
  });

  it("should reject null system revocation data", async () => {
    await expectAppError(revokeRoleBySystem(null), 400, "INVALID_INPUT");

    expect(assignmentFindById).not.toHaveBeenCalled();
  });

  it("should reject an invalid assignment ID", async () => {
    await expectAppError(
      revokeRoleBySystem({
        role_assignment_id: "invalid",
      }),
      400,
      "INVALID_OBJECT_ID",
    );

    expect(assignmentFindById).not.toHaveBeenCalled();
  });

  it("should reject a non-string revocation reason", async () => {
    await expectAppError(
      revokeRoleBySystem({
        role_assignment_id: ASSIGNMENT_ID,
        revocation_reason: 123,
      }),
      400,
      "INVALID_REVOCATION_REASON",
    );

    expect(assignmentFindById).not.toHaveBeenCalled();
  });

  it("should reject a revocation reason longer than 1000 characters", async () => {
    await expectAppError(
      revokeRoleBySystem({
        role_assignment_id: ASSIGNMENT_ID,
        revocation_reason: "a".repeat(1001),
      }),
      400,
      "INVALID_REVOCATION_REASON",
    );

    expect(assignmentFindById).not.toHaveBeenCalled();
  });

  it("should reject an assignment that does not exist", async () => {
    assignmentFindById.mockResolvedValueOnce(null);

    await expectAppError(
      revokeRoleBySystem({
        role_assignment_id: ASSIGNMENT_ID,
      }),
      404,
      "ROLE_ASSIGNMENT_NOT_FOUND",
    );

    expect(assignmentFindOneAndUpdate).not.toHaveBeenCalled();
  });

  it("should reject an assignment that has already been revoked", async () => {
    assignmentFindById.mockResolvedValueOnce(
      createAssignment({
        is_active: false,
        revoked_at: new Date(),
      }),
    );

    await expectAppError(
      revokeRoleBySystem({
        role_assignment_id: ASSIGNMENT_ID,
      }),
      409,
      "ROLE_ASSIGNMENT_ALREADY_REVOKED",
    );

    expect(assignmentFindOneAndUpdate).not.toHaveBeenCalled();
  });

  it("should handle a concurrent system revocation", async () => {
    assignmentFindOneAndUpdate.mockResolvedValueOnce(null);

    assignmentFindById
      .mockResolvedValueOnce(createAssignment())
      .mockResolvedValueOnce(
        createAssignment({
          is_active: false,
          revoked_at: new Date(),
        }),
      );

    await expectAppError(
      revokeRoleBySystem({
        role_assignment_id: ASSIGNMENT_ID,
      }),
      409,
      "ROLE_ASSIGNMENT_ALREADY_REVOKED",
    );

    expect(assignmentFindById).toHaveBeenCalledTimes(2);
    expect(staffFindById).not.toHaveBeenCalled();
  });
});

// -----------------------------------------------------------------------------
// getStaffRoles
// -----------------------------------------------------------------------------

describe("getStaffRoles", () => {
  it("should reject null options", async () => {
    await expectAppError(getStaffRoles(STAFF_ID, null), 400, "INVALID_INPUT");

    expect(staffFindById).not.toHaveBeenCalled();
  });

  it("should return active role assignments by default", async () => {
    const assignments = [createAssignment()];
    const query = createQueryChain(assignments);

    assignmentFind.mockReturnValueOnce(query);

    const result = await getStaffRoles(STAFF_ID);

    expect(result).toBe(assignments);

    expect(assignmentFind).toHaveBeenCalledWith({
      staff_id: STAFF_ID,
      is_active: true,
    });

    expect(query.populate).toHaveBeenCalledWith(
      "role_id",
      "role_key name description permission_ids is_system is_active",
    );

    expect(query.populate).toHaveBeenCalledWith(
      "assigned_by_staff_id",
      "employee_code department job_title employment_status",
    );

    expect(query.populate).toHaveBeenCalledWith(
      "revoked_by_staff_id",
      "employee_code department job_title employment_status",
    );

    expect(query.sort).toHaveBeenCalledWith({
      assigned_at: -1,
    });
  });

  it("should include inactive assignments when requested", async () => {
    const query = createQueryChain([]);

    assignmentFind.mockReturnValueOnce(query);

    await getStaffRoles(STAFF_ID, {
      includeInactive: true,
    });

    expect(assignmentFind).toHaveBeenCalledWith({
      staff_id: STAFF_ID,
    });
  });

  it("should reject an invalid staff ID", async () => {
    await expectAppError(getStaffRoles("invalid"), 400, "INVALID_OBJECT_ID");

    expect(staffFindById).not.toHaveBeenCalled();
  });

  it("should reject when the staff member does not exist", async () => {
    staffFindById.mockResolvedValueOnce(null);

    await expectAppError(getStaffRoles(STAFF_ID), 404, "STAFF_NOT_FOUND");

    expect(assignmentFind).not.toHaveBeenCalled();
  });

  it("should reject a non-Boolean includeInactive option", async () => {
    await expectAppError(
      getStaffRoles(STAFF_ID, {
        includeInactive: "true",
      }),
      400,
      "INVALID_FILTER",
    );

    expect(assignmentFind).not.toHaveBeenCalled();
  });

  it("should allow retrieving assignments for inactive staff members", async () => {
    staffFindById.mockResolvedValueOnce(
      createStaff({
        employment_status: "terminated",
      }),
    );

    const query = createQueryChain([]);

    assignmentFind.mockReturnValueOnce(query);

    await getStaffRoles(STAFF_ID, {
      includeInactive: true,
    });

    expect(assignmentFind).toHaveBeenCalledWith({
      staff_id: STAFF_ID,
    });
  });
});

// -----------------------------------------------------------------------------
// getRoleStaff
// -----------------------------------------------------------------------------

describe("getRoleStaff", () => {
  it("should reject null options", async () => {
    await expectAppError(getRoleStaff(ROLE_ID, null), 400, "INVALID_INPUT");

    expect(roleFindById).not.toHaveBeenCalled();
  });

  it("should return active assignments for a role by default", async () => {
    const assignments = [createAssignment()];
    const query = createQueryChain(assignments);

    assignmentFind.mockReturnValueOnce(query);

    const result = await getRoleStaff(ROLE_ID);

    expect(result).toBe(assignments);

    expect(assignmentFind).toHaveBeenCalledWith({
      role_id: ROLE_ID,
      is_active: true,
    });

    expect(query.populate).toHaveBeenCalledWith(
      "staff_id",
      "employee_code department job_title employment_status",
    );

    expect(query.populate).toHaveBeenCalledWith(
      "assigned_by_staff_id",
      "employee_code department job_title employment_status",
    );

    expect(query.populate).toHaveBeenCalledWith(
      "revoked_by_staff_id",
      "employee_code department job_title employment_status",
    );

    expect(query.sort).toHaveBeenCalledWith({
      assigned_at: -1,
    });
  });

  it("should include inactive assignments when requested", async () => {
    const query = createQueryChain([]);

    assignmentFind.mockReturnValueOnce(query);

    await getRoleStaff(ROLE_ID, {
      includeInactive: true,
    });

    expect(assignmentFind).toHaveBeenCalledWith({
      role_id: ROLE_ID,
    });
  });

  it("should reject an invalid role ID", async () => {
    await expectAppError(getRoleStaff("invalid"), 400, "INVALID_OBJECT_ID");

    expect(roleFindById).not.toHaveBeenCalled();
  });

  it("should reject when the role does not exist", async () => {
    roleFindById.mockResolvedValueOnce(null);

    await expectAppError(getRoleStaff(ROLE_ID), 404, "ROLE_NOT_FOUND");

    expect(assignmentFind).not.toHaveBeenCalled();
  });

  it("should reject a non-Boolean includeInactive option", async () => {
    await expectAppError(
      getRoleStaff(ROLE_ID, {
        includeInactive: 1,
      }),
      400,
      "INVALID_FILTER",
    );

    expect(assignmentFind).not.toHaveBeenCalled();
  });

  it("should allow retrieving assignments for inactive roles", async () => {
    roleFindById.mockResolvedValueOnce(
      createRole({
        is_active: false,
      }),
    );

    const query = createQueryChain([]);

    assignmentFind.mockReturnValueOnce(query);

    await getRoleStaff(ROLE_ID, {
      includeInactive: true,
    });

    expect(assignmentFind).toHaveBeenCalledWith({
      role_id: ROLE_ID,
    });
  });
});

// -----------------------------------------------------------------------------
// listRoleAssignments
// -----------------------------------------------------------------------------

describe("listRoleAssignments", () => {
  it("should reject null filters", async () => {
    await expectAppError(listRoleAssignments(null), 400, "INVALID_INPUT");

    expect(assignmentFind).not.toHaveBeenCalled();
  });

  it("should return assignments with default pagination", async () => {
    const assignments = [createAssignment()];
    const query = createQueryChain(assignments);

    assignmentFind.mockReturnValueOnce(query);
    assignmentCountDocuments.mockResolvedValueOnce(1);

    const result = await listRoleAssignments();

    expect(result).toEqual({
      items: assignments,
      pagination: {
        page: 1,
        limit: 20,
        total: 1,
        totalPages: 1,
      },
    });

    expect(assignmentFind).toHaveBeenCalledWith({});
    expect(assignmentCountDocuments).toHaveBeenCalledWith({});

    expect(query.skip).toHaveBeenCalledWith(0);
    expect(query.limit).toHaveBeenCalledWith(20);

    expect(query.sort).toHaveBeenCalledWith({
      assigned_at: -1,
    });
  });

  it("should apply the provided filters", async () => {
    const filters = {
      staff_id: STAFF_ID,
      role_id: ROLE_ID,
      is_active: true,
      assigned_by_staff_id: ASSIGNING_STAFF_ID,
      revoked_by_staff_id: SECOND_STAFF_ID,
    };

    const query = createQueryChain([]);

    assignmentFind.mockReturnValueOnce(query);

    await listRoleAssignments(filters);

    expect(assignmentFind).toHaveBeenCalledWith(filters);
    expect(assignmentCountDocuments).toHaveBeenCalledWith(filters);
  });

  it("should apply custom pagination", async () => {
    const query = createQueryChain([]);

    assignmentFind.mockReturnValueOnce(query);

    assignmentCountDocuments.mockResolvedValueOnce(45);

    const result = await listRoleAssignments({
      page: 3,
      limit: 10,
    });

    expect(query.skip).toHaveBeenCalledWith(20);
    expect(query.limit).toHaveBeenCalledWith(10);

    expect(result.pagination).toEqual({
      page: 3,
      limit: 10,
      total: 45,
      totalPages: 5,
    });
  });

  it("should calculate zero total pages when there are no results", async () => {
    assignmentCountDocuments.mockResolvedValueOnce(0);

    const result = await listRoleAssignments();

    expect(result.pagination.totalPages).toBe(0);
  });

  it("should reject an invalid staff ID filter", async () => {
    await expectAppError(
      listRoleAssignments({
        staff_id: "invalid",
      }),
      400,
      "INVALID_OBJECT_ID",
    );

    expect(assignmentFind).not.toHaveBeenCalled();
  });

  it("should reject an invalid role ID filter", async () => {
    await expectAppError(
      listRoleAssignments({
        role_id: "invalid",
      }),
      400,
      "INVALID_OBJECT_ID",
    );
  });

  it("should reject an invalid assigned_by_staff_id filter", async () => {
    await expectAppError(
      listRoleAssignments({
        assigned_by_staff_id: "invalid",
      }),
      400,
      "INVALID_OBJECT_ID",
    );
  });

  it("should reject an invalid revoked_by_staff_id filter", async () => {
    await expectAppError(
      listRoleAssignments({
        revoked_by_staff_id: "invalid",
      }),
      400,
      "INVALID_OBJECT_ID",
    );
  });

  it("should reject a non-Boolean is_active filter", async () => {
    await expectAppError(
      listRoleAssignments({
        is_active: "true",
      }),
      400,
      "INVALID_FILTER",
    );
  });

  it("should accept false as an is_active filter", async () => {
    const query = createQueryChain([]);

    assignmentFind.mockReturnValueOnce(query);

    await listRoleAssignments({
      is_active: false,
    });

    expect(assignmentFind).toHaveBeenCalledWith({
      is_active: false,
    });
  });

  it("should reject a page value of zero", async () => {
    await expectAppError(
      listRoleAssignments({
        page: 0,
      }),
      400,
      "INVALID_PAGINATION",
    );
  });

  it("should reject a negative page value", async () => {
    await expectAppError(
      listRoleAssignments({
        page: -1,
      }),
      400,
      "INVALID_PAGINATION",
    );
  });

  it("should reject a non-integer page value", async () => {
    await expectAppError(
      listRoleAssignments({
        page: 1.5,
      }),
      400,
      "INVALID_PAGINATION",
    );
  });

  it("should reject a limit value of zero", async () => {
    await expectAppError(
      listRoleAssignments({
        limit: 0,
      }),
      400,
      "INVALID_PAGINATION",
    );
  });

  it("should reject a negative limit value", async () => {
    await expectAppError(
      listRoleAssignments({
        limit: -1,
      }),
      400,
      "INVALID_PAGINATION",
    );
  });

  it("should reject a non-integer limit value", async () => {
    await expectAppError(
      listRoleAssignments({
        limit: 10.5,
      }),
      400,
      "INVALID_PAGINATION",
    );
  });

  it("should reject a limit greater than 100", async () => {
    await expectAppError(
      listRoleAssignments({
        limit: 101,
      }),
      400,
      "INVALID_PAGINATION",
    );
  });

  it("should accept the maximum page size of 100", async () => {
    const query = createQueryChain([]);

    assignmentFind.mockReturnValueOnce(query);

    await listRoleAssignments({
      limit: 100,
    });

    expect(query.limit).toHaveBeenCalledWith(100);
  });

  it("should populate all related documents", async () => {
    const query = createQueryChain([]);

    assignmentFind.mockReturnValueOnce(query);

    await listRoleAssignments();

    expect(query.populate).toHaveBeenCalledWith(
      "staff_id",
      "employee_code department job_title employment_status",
    );

    expect(query.populate).toHaveBeenCalledWith(
      "role_id",
      "role_key name description permission_ids is_system is_active",
    );

    expect(query.populate).toHaveBeenCalledWith(
      "assigned_by_staff_id",
      "employee_code department job_title employment_status",
    );

    expect(query.populate).toHaveBeenCalledWith(
      "revoked_by_staff_id",
      "employee_code department job_title employment_status",
    );
  });

  it("should execute the records query and count query together", async () => {
    const query = createQueryChain([]);

    assignmentFind.mockReturnValueOnce(query);
    assignmentCountDocuments.mockResolvedValueOnce(10);

    await listRoleAssignments();

    expect(assignmentFind).toHaveBeenCalledTimes(1);
    expect(assignmentCountDocuments).toHaveBeenCalledTimes(1);
  });

  it("should reject an unsafe page integer", async () => {
    await expectAppError(
      listRoleAssignments({
        page: Number.MAX_SAFE_INTEGER + 1,
      }),
      400,
      "INVALID_PAGINATION",
    );

    expect(assignmentFind).not.toHaveBeenCalled();
  });

  it("should reject an unsafe limit integer", async () => {
    await expectAppError(
      listRoleAssignments({
        limit: Number.MAX_SAFE_INTEGER + 1,
      }),
      400,
      "INVALID_PAGINATION",
    );

    expect(assignmentFind).not.toHaveBeenCalled();
  });

  it("should reject pagination when the calculated skip exceeds the safe integer range", async () => {
    await expectAppError(
      listRoleAssignments({
        page: Number.MAX_SAFE_INTEGER,
        limit: 100,
      }),
      400,
      "INVALID_PAGINATION",
    );

    expect(assignmentFind).not.toHaveBeenCalled();
  });
});
