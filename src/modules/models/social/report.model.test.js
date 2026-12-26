
import mongoose from "mongoose";
import { describe, it, expect } from "vitest";

import Report, {
  REPORT_TARGET_TYPES,
  REPORT_REASONS,
  REPORT_STATUSES,
  REPORT_PRIORITIES,
} from "./report.model.js";

const createValidReport = (overrides = {}) =>
  new Report({
    reporter: new mongoose.Types.ObjectId(),
    targetType: "Property",
    targetId: new mongoose.Types.ObjectId(),
    reasonCode: "fraud",
    ...overrides,
  });

const createValidEvidence = (overrides = {}) => ({
  storagePath: "reports/evidence/image-01.jpg",
  fileName: "evidence.jpg",
  mimeType: "image/jpeg",
  size: 1024,
  ...overrides,
});

describe("Report Model", () => {
  describe("Schema Validation", () => {
    it("should create a valid report", async () => {
      const report = createValidReport();

      await expect(report.validate()).resolves.toBeUndefined();
    });

    it("should require reporter", async () => {
      const report = createValidReport({
        reporter: undefined,
      });

      await expect(report.validate()).rejects.toThrow();
    });

    it("should require targetType", async () => {
      const report = createValidReport({
        targetType: undefined,
      });

      await expect(report.validate()).rejects.toThrow();
    });

    it("should require targetId", async () => {
      const report = createValidReport({
        targetId: undefined,
      });

      await expect(report.validate()).rejects.toThrow();
    });

    it("should require reasonCode", async () => {
      const report = createValidReport({
        reasonCode: undefined,
      });

      await expect(report.validate()).rejects.toThrow();
    });

    it("should reject an invalid reporter ObjectId", async () => {
      const report = createValidReport({
        reporter: "invalid-id",
      });

      await expect(report.validate()).rejects.toThrow();
    });

    it("should reject an invalid target ObjectId", async () => {
      const report = createValidReport({
        targetId: "invalid-id",
      });

      await expect(report.validate()).rejects.toThrow();
    });

    it.each(REPORT_TARGET_TYPES)(
      "should accept %s as targetType",
      async (targetType) => {
        const report = createValidReport({ targetType });

        await expect(report.validate()).resolves.toBeUndefined();
      },
    );

    it("should reject an unsupported targetType", async () => {
      const report = createValidReport({
        targetType: "Unknown",
      });

      await expect(report.validate()).rejects.toThrow();
    });

    it.each(REPORT_REASONS)(
      "should accept %s as reasonCode",
      async (reasonCode) => {
        const report = createValidReport({ reasonCode });

        await expect(report.validate()).resolves.toBeUndefined();
      },
    );

    it("should reject an unsupported reasonCode", async () => {
      const report = createValidReport({
        reasonCode: "invalid_reason",
      });

      await expect(report.validate()).rejects.toThrow();
    });

    it.each(REPORT_STATUSES)(
      "should accept %s as status",
      async (status) => {
        const report = createValidReport({ status });

        await expect(report.validate()).resolves.toBeUndefined();
      },
    );

    it("should reject an unsupported status", async () => {
      const report = createValidReport({
        status: "pending",
      });

      await expect(report.validate()).rejects.toThrow();
    });

    it.each(REPORT_PRIORITIES)(
      "should accept %s as priority",
      async (priority) => {
        const report = createValidReport({ priority });

        await expect(report.validate()).resolves.toBeUndefined();
      },
    );

    it("should reject an unsupported priority", async () => {
      const report = createValidReport({
        priority: "critical",
      });

      await expect(report.validate()).rejects.toThrow();
    });

    it("should trim title", async () => {
      const report = createValidReport({
        title: "  Suspicious listing  ",
      });

      await report.validate();

      expect(report.title).toBe("Suspicious listing");
    });

    it("should reject title longer than 120 characters", async () => {
      const report = createValidReport({
        title: "a".repeat(121),
      });

      await expect(report.validate()).rejects.toThrow();
    });

    it("should trim description", async () => {
      const report = createValidReport({
        description: "  Inaccurate property information  ",
      });

      await report.validate();

      expect(report.description).toBe(
        "Inaccurate property information",
      );
    });

    it("should reject description longer than 2000 characters", async () => {
      const report = createValidReport({
        description: "a".repeat(2001),
      });

      await expect(report.validate()).rejects.toThrow();
    });

    it("should reject an invalid assignedTo ObjectId", async () => {
      const report = createValidReport({
        assignedTo: "invalid-id",
      });

      await expect(report.validate()).rejects.toThrow();
    });

    it("should reject unknown fields", () => {
      expect(() => {
        createValidReport({
          unknownField: "not allowed",
        });
      }).toThrow(mongoose.Error.StrictModeError);
    });
  });

  describe("Evidence Validation", () => {
    it("should allow a report without evidence", async () => {
      const report = createValidReport();

      await report.validate();

      expect(report.evidence).toEqual([]);
    });

    it("should accept valid evidence", async () => {
      const report = createValidReport({
        evidence: [createValidEvidence()],
      });

      await expect(report.validate()).resolves.toBeUndefined();
    });

    it("should accept up to 5 evidence files", async () => {
      const report = createValidReport({
        evidence: Array.from(
          { length: 5 },
          (_, index) =>
            createValidEvidence({
              storagePath: `reports/evidence/${index}.jpg`,
            }),
        ),
      });

      await expect(report.validate()).resolves.toBeUndefined();
    });

    it("should reject more than 5 evidence files", async () => {
      const report = createValidReport({
        evidence: Array.from(
          { length: 6 },
          (_, index) =>
            createValidEvidence({
              storagePath: `reports/evidence/${index}.jpg`,
            }),
        ),
      });

      await expect(report.validate()).rejects.toThrow();
    });

    it("should require evidence storagePath", async () => {
      const evidence = createValidEvidence({
        storagePath: undefined,
      });

      const report = createValidReport({
        evidence: [evidence],
      });

      await expect(report.validate()).rejects.toThrow();
    });

    it("should reject an empty evidence storagePath", async () => {
      const report = createValidReport({
        evidence: [
          createValidEvidence({
            storagePath: "   ",
          }),
        ],
      });

      await expect(report.validate()).rejects.toThrow();
    });

    it("should reject evidence storagePath longer than 500 characters", async () => {
      const report = createValidReport({
        evidence: [
          createValidEvidence({
            storagePath: "a".repeat(501),
          }),
        ],
      });

      await expect(report.validate()).rejects.toThrow();
    });

    it("should require evidence mimeType", async () => {
      const evidence = createValidEvidence({
        mimeType: undefined,
      });

      const report = createValidReport({
        evidence: [evidence],
      });

      await expect(report.validate()).rejects.toThrow();
    });

    it("should require evidence size", async () => {
      const evidence = createValidEvidence({
        size: undefined,
      });

      const report = createValidReport({
        evidence: [evidence],
      });

      await expect(report.validate()).rejects.toThrow();
    });

    it("should reject evidence size less than 1", async () => {
      const report = createValidReport({
        evidence: [createValidEvidence({ size: 0 })],
      });

      await expect(report.validate()).rejects.toThrow();
    });

    it("should reject decimal evidence size", async () => {
      const report = createValidReport({
        evidence: [createValidEvidence({ size: 1024.5 })],
      });

      await expect(report.validate()).rejects.toThrow();
    });

    it("should reject evidence fileName longer than 255 characters", async () => {
      const report = createValidReport({
        evidence: [
          createValidEvidence({
            fileName: "a".repeat(256),
          }),
        ],
      });

      await expect(report.validate()).rejects.toThrow();
    });

    it("should reject evidence mimeType longer than 100 characters", async () => {
      const report = createValidReport({
        evidence: [
          createValidEvidence({
            mimeType: "a".repeat(101),
          }),
        ],
      });

      await expect(report.validate()).rejects.toThrow();
    });

    it("should trim evidence string fields", async () => {
      const report = createValidReport({
        evidence: [
          createValidEvidence({
            storagePath: "  reports/image.jpg  ",
            fileName: "  image.jpg  ",
            mimeType: "  image/jpeg  ",
          }),
        ],
      });

      await report.validate();

      expect(report.evidence[0].storagePath).toBe(
        "reports/image.jpg",
      );
      expect(report.evidence[0].fileName).toBe("image.jpg");
      expect(report.evidence[0].mimeType).toBe("image/jpeg");
    });

it("should reject unknown evidence fields", () => {
  const report = createValidReport({
    evidence: [createValidEvidence()],
  });

  expect(() => {
    report.evidence[0].set("unknownField", "not allowed");
  }).toThrow(mongoose.Error.StrictModeError);
});

    it("should not create an _id for evidence subdocuments", () => {
      const report = createValidReport({
        evidence: [createValidEvidence()],
      });

      expect(report.evidence[0]._id).toBeUndefined();
    });
  });

  describe("Default Values", () => {
    it("should default status to open", () => {
      const report = createValidReport();

      expect(report.status).toBe("open");
    });

    it("should default priority to medium", () => {
      const report = createValidReport();

      expect(report.priority).toBe("medium");
    });

    it("should default title to an empty string", () => {
      const report = createValidReport();

      expect(report.title).toBe("");
    });

    it("should default description to an empty string", () => {
      const report = createValidReport();

      expect(report.description).toBe("");
    });

    it("should default evidence to an empty array", () => {
      const report = createValidReport();

      expect(report.evidence).toEqual([]);
    });

    it("should default assignedTo to null", () => {
      const report = createValidReport();

      expect(report.assignedTo).toBeNull();
    });

    it("should default resolutionNote to an empty string", () => {
      const report = createValidReport();

      expect(report.resolutionNote).toBe("");
    });

    it("should default moderation dates to null", () => {
      const report = createValidReport();

      expect(report.reviewedAt).toBeNull();
      expect(report.resolvedAt).toBeNull();
      expect(report.closedAt).toBeNull();
    });
  });

  describe("Schema Configuration", () => {
    it("should use timestamps", () => {
      expect(Report.schema.options.timestamps).toBe(true);
    });

    it("should use strict throw mode", () => {
      expect(Report.schema.options.strict).toBe("throw");
    });

    it("should disable versionKey", () => {
      expect(Report.schema.options.versionKey).toBe(false);
    });

    it("should use the correct model name", () => {
      expect(Report.modelName).toBe("Report");
    });

    it("should reference User for reporter", () => {
      expect(Report.schema.path("reporter").options.ref).toBe("User");
    });

    it("should configure targetId with refPath", () => {
      expect(Report.schema.path("targetId").options.refPath).toBe(
        "targetType",
      );
    });

    it("should reference User for assignedTo", () => {
      expect(Report.schema.path("assignedTo").options.ref).toBe("User");
    });

    it("should make reporter immutable", () => {
      expect(Report.schema.path("reporter").options.immutable).toBe(
        true,
      );
    });

    it("should make targetType and targetId immutable", () => {
      expect(
        Report.schema.path("targetType").options.immutable,
      ).toBe(true);

      expect(
        Report.schema.path("targetId").options.immutable,
      ).toBe(true);
    });

    it("should require the main report fields", () => {
      const requiredFields = [
        "reporter",
        "targetType",
        "targetId",
        "reasonCode",
        "status",
        "priority",
      ];

      requiredFields.forEach((field) => {
        expect(Report.schema.path(field).isRequired).toBe(true);
      });
    });

    it("should use strict throw mode for evidence schema", () => {
      const evidencePath = Report.schema.path("evidence");

      expect(evidencePath.schema.options.strict).toBe("throw");
    });
  });

  describe("Indexes", () => {
    it("should define a reporter history index", () => {
      const indexes = Report.schema.indexes();

      const index = indexes.find(
        ([keys]) => keys.reporter === 1 && keys.createdAt === -1,
      );

      expect(index).toBeDefined();
      expect(index[1].name).toBe("reporter_report_history");
    });

    it("should define a reported resource history index", () => {
      const indexes = Report.schema.indexes();

      const index = indexes.find(
        ([keys]) =>
          keys.targetType === 1 &&
          keys.targetId === 1 &&
          keys.createdAt === -1,
      );

      expect(index).toBeDefined();
      expect(index[1].name).toBe("reported_resource_history");
    });

    it("should define a moderation queue index", () => {
      const indexes = Report.schema.indexes();

      const index = indexes.find(
        ([keys]) =>
          keys.status === 1 &&
          keys.priority === 1 &&
          keys.createdAt === 1,
      );

      expect(index).toBeDefined();
      expect(index[1].name).toBe("moderation_queue");
    });

    it("should define an assigned moderator reports index", () => {
      const indexes = Report.schema.indexes();

      const index = indexes.find(
        ([keys]) =>
          keys.assignedTo === 1 &&
          keys.status === 1 &&
          keys.createdAt === -1,
      );

      expect(index).toBeDefined();
      expect(index[1].name).toBe("assigned_moderator_reports");
    });

    it("should not define unique indexes", () => {
      const indexes = Report.schema.indexes();

      const uniqueIndexes = indexes.filter(
        ([, options]) => options.unique === true,
      );

      expect(uniqueIndexes).toHaveLength(0);
    });
  });
});
