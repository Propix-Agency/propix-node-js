import mongoose from "mongoose";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  Report: {
    create: vi.fn(),
    findById: vi.fn(),
    find: vi.fn(),
    countDocuments: vi.fn(),
  },

  findActiveUserOrThrow: vi.fn(),
  findSocialTargetOrThrow: vi.fn(),
  normalizeObjectId: vi.fn(),

  reportSave: vi.fn(),
  querySession: vi.fn(),
  queryPopulate: vi.fn(),
  querySort: vi.fn(),
  querySkip: vi.fn(),
  queryLimit: vi.fn(),
  queryLean: vi.fn(),
}));

vi.mock("../../models/social/report.model.js", () => ({
  default: mocks.Report,
  REPORT_TARGET_TYPES: [
    "User",
    "Property",
    "Service",
    "Post",
    "Comment",
    "Review",
  ],
  REPORT_REASONS: [
    "fraud",
    "spam",
    "inaccurate",
    "inappropriate",
    "harassment",
    "impersonation",
    "scam",
    "other",
  ],
  REPORT_STATUSES: [
    "open",
    "under_review",
    "resolved",
    "dismissed",
    "canceled",
  ],
  REPORT_PRIORITIES: ["low", "medium", "high", "urgent"],
}));

vi.mock("./social.helpers.js", () => ({
  normalizeObjectId: mocks.normalizeObjectId,
  findActiveUserOrThrow: mocks.findActiveUserOrThrow,
  findSocialTargetOrThrow: mocks.findSocialTargetOrThrow,
}));

import {
  assignReport,
  cancelReport,
  createReport,
  getMyReports,
  getReportById,
  getReports,
  updateReportStatus,
} from "./report.service.js";

import { AppError } from "../../../middlewares/errorHandling/appError.js";

const createId = () => new mongoose.Types.ObjectId();

function createQuery(result) {
  const query = {
    session: mocks.querySession,
    populate: mocks.queryPopulate,
    sort: mocks.querySort,
    skip: mocks.querySkip,
    limit: mocks.queryLimit,
    lean: mocks.queryLean,
    then(resolve, reject) {
      return Promise.resolve(result).then(resolve, reject);
    },
  };

  mocks.querySession.mockImplementation(() => query);
  mocks.queryPopulate.mockImplementation(() => query);
  mocks.querySort.mockImplementation(() => query);
  mocks.querySkip.mockImplementation(() => query);
  mocks.queryLimit.mockImplementation(() => query);
  mocks.queryLean.mockImplementation(() => query);

  return query;
}

function createReportDocument(overrides = {}) {
  return {
    _id: createId(),
    reporter: createId(),
    targetType: "Property",
    targetId: createId(),
    title: "",
    reasonCode: "fraud",
    description: "",
    evidence: [],
    status: "open",
    priority: "medium",
    assignedTo: null,
    resolutionNote: "",
    reviewedAt: null,
    resolvedAt: null,
    closedAt: null,
    save: mocks.reportSave,
    ...overrides,
  };
}

describe("Report Service", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.normalizeObjectId.mockImplementation((value, field = "id") => {
      const candidate =
        value &&
        typeof value === "object" &&
        !(value instanceof mongoose.Types.ObjectId)
          ? value._id
          : value;

      if (candidate instanceof mongoose.Types.ObjectId) {
        return candidate;
      }

      if (
        typeof candidate !== "string" ||
        !/^[a-fA-F0-9]{24}$/.test(candidate)
      ) {
        throw new AppError(
          400,
          `${field} must be a valid MongoDB ObjectId.`,
          "INVALID_REFERENCE",
        );
      }

      return new mongoose.Types.ObjectId(candidate);
    });

    mocks.findActiveUserOrThrow.mockResolvedValue({
      _id: createId(),
      account_status: "active",
    });

    mocks.findSocialTargetOrThrow.mockImplementation(
      async (targetType, targetId) => ({
        _id: targetId,
        targetType,
      }),
    );

    mocks.reportSave.mockResolvedValue(undefined);

    mocks.Report.create.mockImplementation(async (data) => ({
      _id: createId(),
      ...data,
    }));

    mocks.Report.countDocuments.mockResolvedValue(0);
  });

  describe("createReport", () => {
    it.each(["User", "Property", "Service", "Post", "Comment", "Review"])(
      "should create a report for %s target",
      async (targetType) => {
        const reporterId = createId();
        const targetId = createId();

        const result = await createReport(reporterId, {
          targetType,
          targetId,
          reasonCode: "fraud",
        });

        expect(mocks.findActiveUserOrThrow).toHaveBeenCalledWith(reporterId);

        expect(mocks.findSocialTargetOrThrow).toHaveBeenCalledWith(
          targetType,
          targetId,
        );

        expect(mocks.Report.create).toHaveBeenCalledWith(
          expect.objectContaining({
            reporter: reporterId,
            targetType,
            targetId,
            reasonCode: "fraud",
          }),
        );

        expect(result.targetType).toBe(targetType);
      },
    );

    it("should create a report with all optional fields", async () => {
      const reporterId = createId();
      const targetId = createId();

      const input = {
        targetType: "Property",
        targetId,
        title: "Suspicious listing",
        reasonCode: "fraud",
        description: "The listing contains misleading information.",
        evidence: [
          {
            storagePath: "reports/evidence/image.jpg",
            fileName: "image.jpg",
            mimeType: "image/jpeg",
            size: 1024,
          },
        ],
      };

      await createReport(reporterId, input);

      expect(mocks.Report.create).toHaveBeenCalledWith({
        reporter: reporterId,
        targetType: "Property",
        targetId,
        title: input.title,
        reasonCode: input.reasonCode,
        description: input.description,
        evidence: input.evidence,
      });
    });

    it("should reject an invalid reporter ID", async () => {
      await expect(
        createReport("invalid-id", {
          targetType: "Property",
          targetId: createId(),
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_REFERENCE",
      });

      expect(mocks.Report.create).not.toHaveBeenCalled();
    });

    it("should reject an unsupported target type", async () => {
      await expect(
        createReport(createId(), {
          targetType: "Unknown",
          targetId: createId(),
          reasonCode: "fraud",
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_REPORT_TARGET_TYPE",
      });

      expect(mocks.findSocialTargetOrThrow).not.toHaveBeenCalled();
    });

    it("should reject an inactive reporter", async () => {
      mocks.findActiveUserOrThrow.mockRejectedValue(
        new AppError(
          403,
          "This user account is not active.",
          "USER_ACCOUNT_INACTIVE",
        ),
      );

      await expect(
        createReport(createId(), {
          targetType: "Property",
          targetId: createId(),
          reasonCode: "fraud",
        }),
      ).rejects.toMatchObject({
        statusCode: 403,
        code: "USER_ACCOUNT_INACTIVE",
      });

      expect(mocks.findSocialTargetOrThrow).not.toHaveBeenCalled();
    });

    it("should reject reporting a missing target", async () => {
      mocks.findSocialTargetOrThrow.mockRejectedValue(
        new AppError(404, "Property not found.", "NOT_FOUND"),
      );

      await expect(
        createReport(createId(), {
          targetType: "Property",
          targetId: createId(),
          reasonCode: "fraud",
        }),
      ).rejects.toMatchObject({
        statusCode: 404,
        code: "NOT_FOUND",
      });

      expect(mocks.Report.create).not.toHaveBeenCalled();
    });

    it("should prevent users from reporting themselves", async () => {
      const reporterId = createId();

      await expect(
        createReport(reporterId, {
          targetType: "User",
          targetId: reporterId,
          reasonCode: "fraud",
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "SELF_REPORT_NOT_ALLOWED",
      });

      expect(mocks.Report.create).not.toHaveBeenCalled();
    });

    it("should allow reporting another user", async () => {
      const reporterId = createId();
      const targetId = createId();

      await expect(
        createReport(reporterId, {
          targetType: "User",
          targetId,
          reasonCode: "fraud",
        }),
      ).resolves.toBeDefined();
    });
  });

  describe("cancelReport", () => {
    it("should cancel an open report", async () => {
      const reporterId = createId();
      const report = createReportDocument({
        reporter: reporterId,
      });

      mocks.Report.findById.mockResolvedValue(report);

      const result = await cancelReport(report._id, reporterId);

      expect(result.status).toBe("canceled");
      expect(result.closedAt).toBeInstanceOf(Date);
      expect(mocks.reportSave).toHaveBeenCalledOnce();
    });

    it("should propagate database errors when saving a canceled report", async () => {
      const reporterId = createId();
      const report = createReportDocument({
        reporter: reporterId,
      });
      const databaseError = new Error("Database save failed.");

      mocks.Report.findById.mockResolvedValue(report);
      mocks.reportSave.mockRejectedValueOnce(databaseError);

      await expect(cancelReport(report._id, reporterId)).rejects.toBe(
        databaseError,
      );
    });

    it("should reject an invalid report ID", async () => {
      await expect(
        cancelReport("invalid-id", createId()),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_REFERENCE",
      });
    });

    it("should reject a missing report", async () => {
      mocks.Report.findById.mockResolvedValue(null);

      await expect(cancelReport(createId(), createId())).rejects.toMatchObject({
        statusCode: 404,
        code: "NOT_FOUND",
      });
    });

    it("should reject cancellation by another user", async () => {
      const report = createReportDocument();

      mocks.Report.findById.mockResolvedValue(report);

      await expect(cancelReport(report._id, createId())).rejects.toMatchObject({
        statusCode: 403,
        code: "REPORT_ACCESS_DENIED",
      });

      expect(mocks.reportSave).not.toHaveBeenCalled();
    });

    it.each(["under_review", "resolved", "dismissed", "canceled"])(
      "should reject cancellation when status is %s",
      async (status) => {
        const reporterId = createId();
        const report = createReportDocument({
          reporter: reporterId,
          status,
        });

        mocks.Report.findById.mockResolvedValue(report);

        await expect(
          cancelReport(report._id, reporterId),
        ).rejects.toMatchObject({
          statusCode: 409,
          code: "REPORT_CANNOT_BE_CANCELED",
        });

        expect(mocks.reportSave).not.toHaveBeenCalled();
      },
    );
  });

  describe("assignReport", () => {
    it("should assign a report to an active moderator", async () => {
      const moderatorId = createId();
      const report = createReportDocument();

      mocks.Report.findById.mockResolvedValue(report);

      const result = await assignReport(report._id, moderatorId);

      expect(mocks.findActiveUserOrThrow).toHaveBeenCalledWith(moderatorId);

      expect(result.assignedTo).toBe(moderatorId);
      expect(result.status).toBe("under_review");
      expect(result.reviewedAt).toBeInstanceOf(Date);
      expect(mocks.reportSave).toHaveBeenCalledOnce();
    });

    it("should propagate database errors when saving an assigned report", async () => {
      const moderatorId = createId();
      const report = createReportDocument();
      const databaseError = new Error("Database save failed.");

      mocks.Report.findById.mockResolvedValue(report);
      mocks.reportSave.mockRejectedValueOnce(databaseError);

      await expect(assignReport(report._id, moderatorId)).rejects.toBe(
        databaseError,
      );
    });

    it("should preserve the original reviewedAt date", async () => {
      const reviewedAt = new Date("2026-01-01");
      const report = createReportDocument({ reviewedAt });

      mocks.Report.findById.mockResolvedValue(report);

      await assignReport(report._id, createId());

      expect(report.reviewedAt).toBe(reviewedAt);
    });

    it("should reject an inactive moderator", async () => {
      mocks.findActiveUserOrThrow.mockRejectedValue(
        new AppError(403, "Inactive user.", "USER_ACCOUNT_INACTIVE"),
      );

      await expect(assignReport(createId(), createId())).rejects.toMatchObject({
        statusCode: 403,
        code: "USER_ACCOUNT_INACTIVE",
      });

      expect(mocks.Report.findById).not.toHaveBeenCalled();
    });

    it("should reject assigning a missing report", async () => {
      mocks.Report.findById.mockResolvedValue(null);

      await expect(assignReport(createId(), createId())).rejects.toMatchObject({
        statusCode: 404,
        code: "NOT_FOUND",
      });
    });

    it.each(["resolved", "dismissed", "canceled"])(
      "should reject assigning a %s report",
      async (status) => {
        mocks.Report.findById.mockResolvedValue(
          createReportDocument({ status }),
        );

        await expect(
          assignReport(createId(), createId()),
        ).rejects.toMatchObject({
          statusCode: 409,
          code: "REPORT_ALREADY_CLOSED",
        });

        expect(mocks.reportSave).not.toHaveBeenCalled();
      },
    );

    it("should allow reassigning a report under review", async () => {
      const report = createReportDocument({
        status: "under_review",
      });

      const moderatorId = createId();

      mocks.Report.findById.mockResolvedValue(report);

      await assignReport(report._id, moderatorId);

      expect(report.assignedTo).toBe(moderatorId);
      expect(mocks.reportSave).toHaveBeenCalledOnce();
    });
  });

  describe("updateReportStatus", () => {
    it.each(["open", "under_review", "resolved", "dismissed"])(
      "should update the report status to %s",
      async (status) => {
        const report = createReportDocument();

        mocks.Report.findById.mockResolvedValue(report);

        const result = await updateReportStatus(report._id, {
          status,
        });

        expect(result.status).toBe(status);
        expect(mocks.reportSave).toHaveBeenCalledOnce();
      },
    );

    it("should propagate database errors when saving an updated report status", async () => {
      const report = createReportDocument();
      const databaseError = new Error("Database save failed.");

      mocks.Report.findById.mockResolvedValue(report);
      mocks.reportSave.mockRejectedValueOnce(databaseError);

      await expect(
        updateReportStatus(report._id, {
          status: "under_review",
        }),
      ).rejects.toBe(databaseError);
    });

    it.each(["low", "medium", "high", "urgent"])(
      "should update the report priority to %s",
      async (priority) => {
        const report = createReportDocument();

        mocks.Report.findById.mockResolvedValue(report);

        const result = await updateReportStatus(report._id, {
          priority,
        });

        expect(result.priority).toBe(priority);
        expect(mocks.reportSave).toHaveBeenCalledOnce();
      },
    );

    it("should update the resolution note", async () => {
      const report = createReportDocument();

      mocks.Report.findById.mockResolvedValue(report);

      await updateReportStatus(report._id, {
        resolutionNote: "Reviewed and addressed.",
      });

      expect(report.resolutionNote).toBe("Reviewed and addressed.");
    });

    it("should set reviewedAt when moving to under_review", async () => {
      const report = createReportDocument();

      mocks.Report.findById.mockResolvedValue(report);

      await updateReportStatus(report._id, {
        status: "under_review",
      });

      expect(report.reviewedAt).toBeInstanceOf(Date);
    });

    it("should set resolvedAt and closedAt when resolving", async () => {
      const report = createReportDocument();

      mocks.Report.findById.mockResolvedValue(report);

      await updateReportStatus(report._id, {
        status: "resolved",
      });

      expect(report.reviewedAt).toBeInstanceOf(Date);
      expect(report.resolvedAt).toBeInstanceOf(Date);
      expect(report.closedAt).toBeInstanceOf(Date);
    });

    it("should set reviewedAt and closedAt when dismissing", async () => {
      const report = createReportDocument();

      mocks.Report.findById.mockResolvedValue(report);

      await updateReportStatus(report._id, {
        status: "dismissed",
      });

      expect(report.reviewedAt).toBeInstanceOf(Date);
      expect(report.closedAt).toBeInstanceOf(Date);
      expect(report.resolvedAt).toBeNull();
    });

    it("should preserve the original reviewedAt date", async () => {
      const reviewedAt = new Date("2026-01-01");
      const report = createReportDocument({ reviewedAt });

      mocks.Report.findById.mockResolvedValue(report);

      await updateReportStatus(report._id, {
        status: "under_review",
      });

      expect(report.reviewedAt).toBe(reviewedAt);
    });

    it("should reject an invalid status", async () => {
      const report = createReportDocument();

      mocks.Report.findById.mockResolvedValue(report);

      await expect(
        updateReportStatus(report._id, {
          status: "invalid",
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_REPORT_STATUS",
      });
    });

    it("should reject canceling through the moderation operation", async () => {
      const report = createReportDocument();

      mocks.Report.findById.mockResolvedValue(report);

      await expect(
        updateReportStatus(report._id, {
          status: "canceled",
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "REPORT_CANCELLATION_RESTRICTED",
      });
    });

    it("should reject an invalid priority", async () => {
      const report = createReportDocument();

      mocks.Report.findById.mockResolvedValue(report);

      await expect(
        updateReportStatus(report._id, {
          priority: "critical",
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_REPORT_PRIORITY",
      });
    });

    it.each(["resolved", "dismissed", "canceled"])(
      "should reject updating a finalized report with status %s",
      async (status) => {
        const report = createReportDocument({ status });

        mocks.Report.findById.mockResolvedValue(report);

        await expect(
          updateReportStatus(report._id, {
            priority: "high",
          }),
        ).rejects.toMatchObject({
          statusCode: 409,
          code: "REPORT_ALREADY_CLOSED",
        });

        expect(mocks.reportSave).not.toHaveBeenCalled();
      },
    );

    it("should reject updating a missing report", async () => {
      mocks.Report.findById.mockResolvedValue(null);

      await expect(
        updateReportStatus(createId(), {
          status: "resolved",
        }),
      ).rejects.toMatchObject({
        statusCode: 404,
        code: "NOT_FOUND",
      });
    });
  });

  describe("getReportById", () => {
    it("should retrieve a report with populated reporter and moderator", async () => {
      const report = createReportDocument();

      const query = createQuery(report);

      mocks.Report.findById.mockReturnValue(query);

      const result = await getReportById(report._id);

      expect(mocks.queryPopulate).toHaveBeenCalledTimes(2);

      expect(mocks.queryPopulate).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          path: "reporter",
        }),
      );

      expect(mocks.queryPopulate).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          path: "assignedTo",
        }),
      );

      expect(mocks.queryLean).toHaveBeenCalledOnce();
      expect(result).toBe(report);
    });

    it("should propagate database errors when retrieving a report", async () => {
      const databaseError = new Error("Database query failed.");

      mocks.Report.findById.mockReturnValue({
        populate: mocks.queryPopulate,
        lean: mocks.queryLean,
      });

      mocks.queryLean.mockRejectedValueOnce(databaseError);

      await expect(getReportById(createId())).rejects.toBe(databaseError);
    });

    it("should reject an invalid report ID", async () => {
      await expect(getReportById("invalid-id")).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_REFERENCE",
      });
    });

    it("should reject a missing report", async () => {
      mocks.Report.findById.mockReturnValue(createQuery(null));

      await expect(getReportById(createId())).rejects.toMatchObject({
        statusCode: 404,
        code: "NOT_FOUND",
      });
    });
  });

  describe("getMyReports", () => {
    it("should retrieve reports belonging to the specified user", async () => {
      const reporterId = createId();
      const reports = [createReportDocument()];

      mocks.Report.find.mockReturnValue(createQuery(reports));
      mocks.Report.countDocuments.mockResolvedValue(1);

      const result = await getMyReports(reporterId);

      expect(mocks.Report.find).toHaveBeenCalledWith({
        reporter: reporterId,
      });

      expect(mocks.queryPopulate).toHaveBeenCalledWith({
        path: "targetId",
      });

      expect(mocks.querySort).toHaveBeenCalledWith({
        createdAt: -1,
        _id: -1,
      });

      expect(result.data).toBe(reports);
      expect(result.pagination).toEqual({
        page: 1,
        limit: 20,
        total: 1,
        totalPages: 1,
      });
    });

    it("should propagate database errors when retrieving user reports", async () => {
      const databaseError = new Error("Database query failed.");

      mocks.Report.find.mockReturnValue(createQuery([]));
      mocks.queryLean.mockRejectedValueOnce(databaseError);

      await expect(getMyReports(createId())).rejects.toBe(databaseError);
    });

    it("should propagate database errors when counting user reports", async () => {
      const databaseError = new Error("Database count failed.");

      mocks.Report.find.mockReturnValue(createQuery([]));
      mocks.Report.countDocuments.mockRejectedValueOnce(databaseError);

      await expect(getMyReports(createId())).rejects.toBe(databaseError);
    });

    it("should support custom pagination", async () => {
      mocks.Report.find.mockReturnValue(createQuery([]));

      const result = await getMyReports(createId(), {
        page: 3,
        limit: 10,
      });

      expect(mocks.querySkip).toHaveBeenCalledWith(20);
      expect(mocks.queryLimit).toHaveBeenCalledWith(10);

      expect(result.pagination).toEqual({
        page: 3,
        limit: 10,
        total: 0,
        totalPages: 0,
      });
    });

    it("should enforce the maximum page limit", async () => {
      mocks.Report.find.mockReturnValue(createQuery([]));

      const result = await getMyReports(createId(), {
        page: 1,
        limit: 500,
      });

      expect(mocks.queryLimit).toHaveBeenCalledWith(100);
      expect(result.pagination.limit).toBe(100);
    });

    it("should normalize invalid pagination values", async () => {
      mocks.Report.find.mockReturnValue(createQuery([]));

      const result = await getMyReports(createId(), {
        page: -5,
        limit: -10,
      });

      expect(mocks.querySkip).toHaveBeenCalledWith(0);
      expect(mocks.queryLimit).toHaveBeenCalledWith(1);

      expect(result.pagination.page).toBe(1);
      expect(result.pagination.limit).toBe(1);
    });

    it("should handle infinite pagination values safely", async () => {
      mocks.Report.find.mockReturnValue(createQuery([]));

      const result = await getMyReports(createId(), {
        page: Infinity,
        limit: Infinity,
      });

      expect(mocks.querySkip).toHaveBeenCalledWith(0);
      expect(mocks.queryLimit).toHaveBeenCalledWith(20);

      expect(result.pagination.page).toBe(1);
      expect(result.pagination.limit).toBe(20);
    });

    it("should calculate total pages correctly", async () => {
      mocks.Report.find.mockReturnValue(createQuery([]));
      mocks.Report.countDocuments.mockResolvedValue(45);

      const result = await getMyReports(createId(), {
        page: 1,
        limit: 20,
      });

      expect(result.pagination.totalPages).toBe(3);
    });
  });

  describe("getReports", () => {
    it("should retrieve reports with default pagination", async () => {
      const reports = [createReportDocument()];

      mocks.Report.find.mockReturnValue(createQuery(reports));
      mocks.Report.countDocuments.mockResolvedValue(1);

      const result = await getReports();

      expect(mocks.Report.find).toHaveBeenCalledWith({});

      expect(mocks.querySort).toHaveBeenCalledWith({
        createdAt: 1,
        _id: 1,
      });

      expect(result.data).toBe(reports);

      expect(result.pagination).toEqual({
        page: 1,
        limit: 20,
        total: 1,
        totalPages: 1,
      });
    });

    it("should propagate database errors when retrieving reports", async () => {
      const databaseError = new Error("Database query failed.");

      mocks.Report.find.mockReturnValue(createQuery([]));
      mocks.queryLean.mockRejectedValueOnce(databaseError);

      await expect(getReports()).rejects.toBe(databaseError);
    });

    it("should propagate database errors when counting reports", async () => {
      const databaseError = new Error("Database count failed.");

      mocks.Report.find.mockReturnValue(createQuery([]));
      mocks.Report.countDocuments.mockRejectedValueOnce(databaseError);

      await expect(getReports()).rejects.toBe(databaseError);
    });

    it("should filter reports by status", async () => {
      mocks.Report.find.mockReturnValue(createQuery([]));

      await getReports({
        status: "under_review",
      });

      expect(mocks.Report.find).toHaveBeenCalledWith({
        status: "under_review",
      });
    });

    it("should filter reports by priority", async () => {
      mocks.Report.find.mockReturnValue(createQuery([]));

      await getReports({
        priority: "urgent",
      });

      expect(mocks.Report.find).toHaveBeenCalledWith({
        priority: "urgent",
      });
    });

    it("should filter reports by reason code", async () => {
      mocks.Report.find.mockReturnValue(createQuery([]));

      await getReports({
        reasonCode: "fraud",
      });

      expect(mocks.Report.find).toHaveBeenCalledWith({
        reasonCode: "fraud",
      });
    });

    it.each(["User", "Property", "Service", "Post", "Comment", "Review"])(
      "should filter reports by target type %s",
      async (targetType) => {
        mocks.Report.find.mockReturnValue(createQuery([]));

        await getReports({ targetType });

        expect(mocks.Report.find).toHaveBeenCalledWith({
          targetType,
        });
      },
    );

    it("should filter reports by target ID", async () => {
      const targetId = createId();

      mocks.Report.find.mockReturnValue(createQuery([]));

      await getReports({ targetId });

      expect(mocks.Report.find).toHaveBeenCalledWith({
        targetId,
      });
    });

    it("should filter reports by reporter ID", async () => {
      const reporterId = createId();

      mocks.Report.find.mockReturnValue(createQuery([]));

      await getReports({ reporterId });

      expect(mocks.Report.find).toHaveBeenCalledWith({
        reporter: reporterId,
      });
    });

    it("should filter reports by assigned moderator", async () => {
      const assignedTo = createId();

      mocks.Report.find.mockReturnValue(createQuery([]));

      await getReports({ assignedTo });

      expect(mocks.Report.find).toHaveBeenCalledWith({
        assignedTo,
      });
    });

    it("should support multiple filters together", async () => {
      const targetId = createId();
      const reporterId = createId();
      const assignedTo = createId();

      mocks.Report.find.mockReturnValue(createQuery([]));

      await getReports({
        status: "open",
        priority: "urgent",
        reasonCode: "fraud",
        targetType: "Property",
        targetId,
        reporterId,
        assignedTo,
      });

      expect(mocks.Report.find).toHaveBeenCalledWith({
        status: "open",
        priority: "urgent",
        reasonCode: "fraud",
        targetType: "Property",
        targetId,
        reporter: reporterId,
        assignedTo,
      });
    });

    it("should reject an invalid status filter", async () => {
      await expect(getReports({ status: "invalid" })).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_REPORT_STATUS",
      });

      expect(mocks.Report.find).not.toHaveBeenCalled();
    });

    it("should reject an invalid priority filter", async () => {
      await expect(getReports({ priority: "critical" })).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_REPORT_PRIORITY",
      });
    });

    it("should reject an invalid reason code filter", async () => {
      await expect(getReports({ reasonCode: "unknown" })).rejects.toMatchObject(
        {
          statusCode: 400,
          code: "INVALID_REPORT_REASON",
        },
      );
    });

    it("should reject an invalid target type filter", async () => {
      await expect(getReports({ targetType: "Unknown" })).rejects.toMatchObject(
        {
          statusCode: 400,
          code: "INVALID_REPORT_TARGET_TYPE",
        },
      );
    });

    it("should reject an invalid target ID filter", async () => {
      await expect(
        getReports({ targetId: "invalid-id" }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_REFERENCE",
      });
    });

    it("should reject an invalid reporter ID filter", async () => {
      await expect(
        getReports({ reporterId: "invalid-id" }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_REFERENCE",
      });
    });

    it("should reject an invalid assigned moderator ID filter", async () => {
      await expect(
        getReports({ assignedTo: "invalid-id" }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_REFERENCE",
      });
    });

    it("should support custom pagination", async () => {
      mocks.Report.find.mockReturnValue(createQuery([]));
      mocks.Report.countDocuments.mockResolvedValue(25);

      const result = await getReports({
        page: 2,
        limit: 10,
      });

      expect(mocks.querySkip).toHaveBeenCalledWith(10);
      expect(mocks.queryLimit).toHaveBeenCalledWith(10);

      expect(result.pagination).toEqual({
        page: 2,
        limit: 10,
        total: 25,
        totalPages: 3,
      });
    });
  });
});

/*
سنستخدم Vitest + vi.mock لعزل الخدمة عن قاعدة البيانات، واختبار سلوكها بصورة مستقلة.
1. الاختبارات التي سنبنيها
سنغطي سبع مجموعات رئيسية:
المجموعة	الاختبارات المستهدفة
createReport	إنشاء البلاغ، الأنواع الستة، التحقق من المستخدم والهدف، منع الإبلاغ عن النفس
cancelReport	الإلغاء، ملكية البلاغ، الحالات غير المسموحة
assignReport	تعيين المشرف، المستخدم غير النشط، البلاغ المغلق
updateReportStatus	الحالات، الأولويات، ملاحظات الحل، التواريخ، القيم غير الصالحة
getReportById	جلب البلاغ، Populate، البلاغ غير الموجود
getMyReports	التصفية، Populate للهدف، Pagination
getReports	جميع الفلاتر، التحقق من القيم، Pagination

سنضيف كذلك اختبارات Error Handling — معالجة الأخطاء وObjectId Validation — التحقق من المعرّفات.
*/
