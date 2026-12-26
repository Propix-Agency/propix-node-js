
import mongoose from "mongoose";
import { describe, it, expect } from "vitest";

import StaffProfile, { staffSchema } from "./staff.model.js";

import {
  STAFF_DEPARTMENTS,
  STAFF_EMPLOYMENT_TYPES,
  STAFF_EMPLOYMENT_STATUSES,
} from "./staff.constants.js";

describe("StaffProfile Model", () => {
  const userId = new mongoose.Types.ObjectId();

  const validStaff = {
    user_id: userId,
    employee_code: "EMP-001",
    department: "operations",
    job_title: {
      ar: "مدير العمليات",
      en: "Operations Manager",
    },
    employment_type: "full_time",
    employment_status: "active",
    hired_at: new Date("2026-01-01"),
  };

  // --------------------------------------------------
  // Valid Document
  // --------------------------------------------------

  it("should create a valid staff profile", async () => {
    const staff = new StaffProfile(validStaff);

    await expect(staff.validate()).resolves.toBeUndefined();

    expect(staff.user_id.toString()).toBe(userId.toString());
    expect(staff.employee_code).toBe("EMP-001");
    expect(staff.department).toBe("operations");
    expect(staff.job_title.ar).toBe("مدير العمليات");
    expect(staff.job_title.en).toBe("Operations Manager");
  });

  // --------------------------------------------------
  // Required Fields
  // --------------------------------------------------

  it("should require user_id", async () => {
    const staff = new StaffProfile({
      ...validStaff,
      user_id: undefined,
    });

    await expect(staff.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });
  });

  it("should require employee_code", async () => {
    const staff = new StaffProfile({
      ...validStaff,
      employee_code: undefined,
    });

    await expect(staff.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });
  });

  it("should require department", async () => {
    const staff = new StaffProfile({
      ...validStaff,
      department: undefined,
    });

    await expect(staff.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });
  });

  it("should require job_title", async () => {
    const staff = new StaffProfile({
      ...validStaff,
      job_title: undefined,
    });

    await expect(staff.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });
  });

  it("should require employment_type", async () => {
    const staff = new StaffProfile({
      ...validStaff,
      employment_type: undefined,
    });

    await expect(staff.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });
  });

  it("should require hired_at", async () => {
    const staff = new StaffProfile({
      ...validStaff,
      hired_at: undefined,
    });

    await expect(staff.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });
  });

  // --------------------------------------------------
  // Employee Code
  // --------------------------------------------------

  it("should trim and uppercase employee_code", async () => {
    const staff = new StaffProfile({
      ...validStaff,
      employee_code: "  emp-002  ",
    });

    await expect(staff.validate()).resolves.toBeUndefined();

    expect(staff.employee_code).toBe("EMP-002");
  });

  it("should reject employee_code shorter than 3 characters", async () => {
    const staff = new StaffProfile({
      ...validStaff,
      employee_code: "AB",
    });

    await expect(staff.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });
  });

  it("should reject employee_code exceeding 32 characters", async () => {
    const staff = new StaffProfile({
      ...validStaff,
      employee_code: "A".repeat(33),
    });

    await expect(staff.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });
  });

  it("should reject employee_code containing invalid characters", async () => {
    const staff = new StaffProfile({
      ...validStaff,
      employee_code: "EMP 001",
    });

    await expect(staff.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });
  });

  it("should accept employee_code containing letters, numbers, underscores and hyphens", async () => {
    const staff = new StaffProfile({
      ...validStaff,
      employee_code: "EMP_001-A",
    });

    await expect(staff.validate()).resolves.toBeUndefined();
  });

  // --------------------------------------------------
  // Departments
  // --------------------------------------------------

  it("should support all staff departments", async () => {
    for (const department of STAFF_DEPARTMENTS) {
      const staff = new StaffProfile({
        ...validStaff,
        department,
      });

      await expect(staff.validate()).resolves.toBeUndefined();
    }
  });

  it("should reject an invalid department", async () => {
    const staff = new StaffProfile({
      ...validStaff,
      department: "sales",
    });

    await expect(staff.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });
  });

  // --------------------------------------------------
  // Localized Job Title
  // --------------------------------------------------

  it("should require Arabic job title", async () => {
    const staff = new StaffProfile({
      ...validStaff,
      job_title: {
        en: "Operations Manager",
      },
    });

    await expect(staff.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });
  });

  it("should require English job title", async () => {
    const staff = new StaffProfile({
      ...validStaff,
      job_title: {
        ar: "مدير العمليات",
      },
    });

    await expect(staff.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });
  });

  it("should trim localized job titles", async () => {
    const staff = new StaffProfile({
      ...validStaff,
      job_title: {
        ar: "  مدير العمليات  ",
        en: "  Operations Manager  ",
      },
    });

    await expect(staff.validate()).resolves.toBeUndefined();

    expect(staff.job_title.ar).toBe("مدير العمليات");
    expect(staff.job_title.en).toBe("Operations Manager");
  });

  it("should reject Arabic job title shorter than 2 characters", async () => {
    const staff = new StaffProfile({
      ...validStaff,
      job_title: {
        ar: "م",
        en: "Operations Manager",
      },
    });

    await expect(staff.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });
  });

  it("should reject English job title shorter than 2 characters", async () => {
    const staff = new StaffProfile({
      ...validStaff,
      job_title: {
        ar: "مدير العمليات",
        en: "A",
      },
    });

    await expect(staff.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });
  });

  it("should reject localized job titles exceeding 100 characters", async () => {
    const staff = new StaffProfile({
      ...validStaff,
      job_title: {
        ar: "م".repeat(101),
        en: "A".repeat(101),
      },
    });

    await expect(staff.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });
  });

  it("should reject unknown localized job title fields", async () => {
    const staff = new StaffProfile({
      ...validStaff,
      job_title: {
        ar: "مدير العمليات",
        en: "Operations Manager",
        fr: "Gestionnaire",
      },
    });

    await expect(staff.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });
  });

  // --------------------------------------------------
  // Employment Types
  // --------------------------------------------------

  it("should support all employment types", async () => {
    for (const employmentType of STAFF_EMPLOYMENT_TYPES) {
      const staff = new StaffProfile({
        ...validStaff,
        employment_type: employmentType,
      });

      await expect(staff.validate()).resolves.toBeUndefined();
    }
  });

  it("should reject an invalid employment type", async () => {
    const staff = new StaffProfile({
      ...validStaff,
      employment_type: "freelance",
    });

    await expect(staff.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });
  });

  // --------------------------------------------------
  // Employment Status
  // --------------------------------------------------

  it("should default employment_status to active", async () => {
    const staff = new StaffProfile({
      ...validStaff,
      employment_status: undefined,
    });

    expect(staff.employment_status).toBe("active");

    await expect(staff.validate()).resolves.toBeUndefined();
  });

  it("should support all employment statuses", async () => {
    for (const employmentStatus of STAFF_EMPLOYMENT_STATUSES) {
      const staff = new StaffProfile({
        ...validStaff,
        employment_status: employmentStatus,
        terminated_at:
          employmentStatus === "terminated"
            ? new Date("2026-02-01")
            : null,
      });

      await expect(staff.validate()).resolves.toBeUndefined();
    }
  });

  it("should reject an invalid employment status", async () => {
    const staff = new StaffProfile({
      ...validStaff,
      employment_status: "resigned",
    });

    await expect(staff.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });
  });

  // --------------------------------------------------
  // Hiring Date
  // --------------------------------------------------

  it("should accept a valid hiring date", async () => {
    const staff = new StaffProfile({
      ...validStaff,
      hired_at: new Date("2025-06-15"),
    });

    await expect(staff.validate()).resolves.toBeUndefined();
  });

  it("should reject an invalid hiring date", async () => {
    const staff = new StaffProfile({
      ...validStaff,
      hired_at: "invalid-date",
    });

    await expect(staff.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });
  });

  // --------------------------------------------------
  // Termination
  // --------------------------------------------------

  it("should default terminated_at to null", () => {
    const staff = new StaffProfile(validStaff);

    expect(staff.terminated_at).toBeNull();
  });

  it("should default termination_reason to null", () => {
    const staff = new StaffProfile(validStaff);

    expect(staff.termination_reason).toBeNull();
  });

  it("should require terminated_at when employment_status is terminated", async () => {
    const staff = new StaffProfile({
      ...validStaff,
      employment_status: "terminated",
      terminated_at: null,
    });

    await expect(staff.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });

    expect(staff.errors.terminated_at).toBeDefined();
  });

  it("should accept a terminated staff member with a valid termination date", async () => {
    const staff = new StaffProfile({
      ...validStaff,
      employment_status: "terminated",
      terminated_at: new Date("2026-02-01"),
    });

    await expect(staff.validate()).resolves.toBeUndefined();
  });

  it("should reject termination date earlier than hiring date", async () => {
    const staff = new StaffProfile({
      ...validStaff,
      employment_status: "terminated",
      hired_at: new Date("2026-02-01"),
      terminated_at: new Date("2026-01-01"),
    });

    await expect(staff.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });

    expect(staff.errors.terminated_at).toBeDefined();
  });

  it("should accept termination date equal to hiring date", async () => {
    const date = new Date("2026-02-01");

    const staff = new StaffProfile({
      ...validStaff,
      employment_status: "terminated",
      hired_at: date,
      terminated_at: date,
    });

    await expect(staff.validate()).resolves.toBeUndefined();
  });

  it("should reject termination reason exceeding 1000 characters", async () => {
    const staff = new StaffProfile({
      ...validStaff,
      termination_reason: "A".repeat(1001),
    });

    await expect(staff.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });
  });

  it("should trim termination reason", async () => {
    const staff = new StaffProfile({
      ...validStaff,
      termination_reason: "  Contract ended  ",
    });

    await expect(staff.validate()).resolves.toBeUndefined();

    expect(staff.termination_reason).toBe("Contract ended");
  });

  // --------------------------------------------------
  // Reporting Hierarchy
  // --------------------------------------------------

  it("should default reports_to_staff_id to null", () => {
    const staff = new StaffProfile(validStaff);

    expect(staff.reports_to_staff_id).toBeNull();
  });

  it("should accept a valid manager reference", async () => {
    const managerId = new mongoose.Types.ObjectId();

    const staff = new StaffProfile({
      ...validStaff,
      reports_to_staff_id: managerId,
    });

    await expect(staff.validate()).resolves.toBeUndefined();

    expect(staff.reports_to_staff_id.toString()).toBe(
      managerId.toString(),
    );
  });

  it("should reject reporting to itself", async () => {
    const staff = new StaffProfile(validStaff);

    staff.reports_to_staff_id = staff._id;

    await expect(staff.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });

    expect(staff.errors.reports_to_staff_id).toBeDefined();
  });

  // --------------------------------------------------
  // Strict Schema
  // --------------------------------------------------

  it("should reject unknown staff fields", () => {
    expect(() => {
      new StaffProfile({
        ...validStaff,
        salary: 5000,
      });
    }).toThrow();
  });

  it("should reject role fields", () => {
    expect(() => {
      new StaffProfile({
        ...validStaff,
        role: "admin",
      });
    }).toThrow();
  });

  it("should reject permissions fields", () => {
    expect(() => {
      new StaffProfile({
        ...validStaff,
        permissions: ["users.read"],
      });
    }).toThrow();
  });

  it("should not define a password field", () => {
    expect(staffSchema.path("password")).toBeUndefined();
  });

  it("should not define an email field", () => {
    expect(staffSchema.path("email")).toBeUndefined();
  });

  it("should not define a phone field", () => {
    expect(staffSchema.path("phone")).toBeUndefined();
  });

  it("should not define a salary field", () => {
    expect(staffSchema.path("salary")).toBeUndefined();
  });

  // --------------------------------------------------
  // Schema Options
  // --------------------------------------------------

  it("should enable timestamps", () => {
    expect(staffSchema.options.timestamps).toBe(true);
  });

  it("should disable versionKey", () => {
    expect(staffSchema.options.versionKey).toBe(false);
  });

  it("should use strict throw mode", () => {
    expect(staffSchema.options.strict).toBe("throw");
  });

  it("should make user_id immutable", () => {
    expect(staffSchema.path("user_id").options.immutable).toBe(true);
  });

  it("should make employee_code immutable", () => {
    expect(staffSchema.path("employee_code").options.immutable).toBe(true);
  });

  // --------------------------------------------------
  // Indexes
  // --------------------------------------------------

  it("should define a unique user_id index", () => {
    const index = staffSchema.indexes().find(
      ([fields]) => fields.user_id === 1,
    );

    expect(index).toBeDefined();
    expect(index[1].unique).toBe(true);
    expect(index[1].name).toBe("staff_user_unique");
  });

  it("should define a unique employee_code index", () => {
    const index = staffSchema.indexes().find(
      ([fields]) => fields.employee_code === 1,
    );

    expect(index).toBeDefined();
    expect(index[1].unique).toBe(true);
    expect(index[1].name).toBe("staff_employee_code_unique");
  });

  it("should define a department and employment status index", () => {
    const index = staffSchema.indexes().find(
      ([fields]) =>
        fields.department === 1 &&
        fields.employment_status === 1,
    );

    expect(index).toBeDefined();
    expect(index[1].name).toBe(
      "staff_department_status_lookup",
    );
  });

  it("should define a manager lookup index", () => {
    const index = staffSchema.indexes().find(
      ([fields]) => fields.reports_to_staff_id === 1,
    );

    expect(index).toBeDefined();
    expect(index[1].name).toBe("staff_manager_lookup");
  });

  it("should define an employment status and hiring date index", () => {
    const index = staffSchema.indexes().find(
      ([fields]) =>
        fields.employment_status === 1 &&
        fields.hired_at === -1,
    );

    expect(index).toBeDefined();
    expect(index[1].name).toBe(
      "staff_status_hired_at_lookup",
    );
  });
});
