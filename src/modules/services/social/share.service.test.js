
import mongoose from "mongoose";

import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const mocks = vi.hoisted(() => ({
  Share: {
    create: vi.fn(),
    find: vi.fn(),
    countDocuments: vi.fn(),
  },

  normalizeObjectId: vi.fn(),
  findActiveUserOrThrow: vi.fn(),
  findSocialTargetOrThrow: vi.fn(),
}));

vi.mock("../../models/social/share.model.js", () => ({
  default: mocks.Share,
}));

vi.mock("./social.helpers.js", () => ({
  normalizeObjectId: mocks.normalizeObjectId,
  findActiveUserOrThrow: mocks.findActiveUserOrThrow,
  findSocialTargetOrThrow: mocks.findSocialTargetOrThrow,
}));

import {
  createShare,
  getShares,
  getShareCount,
} from "./share.service.js";

// -----------------------------------------------------------------------------
// Test Data
// -----------------------------------------------------------------------------

let userId;
let targetId;
let target;

function createFindQuery(result) {
  const query = {
    populate: vi.fn(),
    sort: vi.fn(),
    skip: vi.fn(),
    limit: vi.fn(),
    lean: vi.fn(),
  };

  query.populate.mockReturnValue(query);
  query.sort.mockReturnValue(query);
  query.skip.mockReturnValue(query);
  query.limit.mockReturnValue(query);
  query.lean.mockResolvedValue(result);

  return query;
}

beforeEach(() => {
  vi.clearAllMocks();

  userId = new mongoose.Types.ObjectId();
  targetId = new mongoose.Types.ObjectId();

  target = {
    _id: targetId,
  };

  mocks.normalizeObjectId.mockImplementation((value) => value);

  mocks.findActiveUserOrThrow.mockResolvedValue({
    _id: userId,
  });

  mocks.findSocialTargetOrThrow.mockResolvedValue(target);
});

// -----------------------------------------------------------------------------
// Share Service
// -----------------------------------------------------------------------------

describe("Share Service", () => {
  // ---------------------------------------------------------------------------
  // Create Share
  // ---------------------------------------------------------------------------

  describe("createShare", () => {
    it("should create a share successfully", async () => {
      const createdShare = {
        _id: new mongoose.Types.ObjectId(),
        user: userId,
        target_type: "Property",
        target_id: targetId,
        channel: "whatsapp",
      };

      mocks.Share.create.mockResolvedValue(createdShare);

      const result = await createShare(
        userId,
        "Property",
        targetId,
        "whatsapp",
      );

      expect(
        mocks.normalizeObjectId,
      ).toHaveBeenCalledWith(userId, "userId");

      expect(
        mocks.findActiveUserOrThrow,
      ).toHaveBeenCalledWith(userId);

      expect(
        mocks.findSocialTargetOrThrow,
      ).toHaveBeenCalledWith("Property", targetId);

      expect(mocks.Share.create).toHaveBeenCalledWith({
        user: userId,
        target_type: "Property",
        target_id: targetId,
        channel: "whatsapp",
      });

      expect(result).toBe(createdShare);
    });

    it.each([
      "Property",
      "Service",
      "Post",
    ])("should accept %s as a target type", async (targetType) => {
      mocks.Share.create.mockResolvedValue({
        target_type: targetType,
      });

      await createShare(
        userId,
        targetType,
        targetId,
        "copy_link",
      );

      expect(
        mocks.findSocialTargetOrThrow,
      ).toHaveBeenCalledWith(targetType, targetId);

      expect(mocks.Share.create).toHaveBeenCalledWith({
        user: userId,
        target_type: targetType,
        target_id: targetId,
        channel: "copy_link",
      });
    });

    it.each([
      "native",
      "copy_link",
      "whatsapp",
      "facebook",
      "messenger",
      "other",
    ])("should accept the %s channel", async (channel) => {
      mocks.Share.create.mockResolvedValue({
        channel,
      });

      await createShare(
        userId,
        "Property",
        targetId,
        channel,
      );

      expect(mocks.Share.create).toHaveBeenCalledWith({
        user: userId,
        target_type: "Property",
        target_id: targetId,
        channel,
      });
    });

    it("should reject when the channel is missing", async () => {
      await expect(
        createShare(
          userId,
          "Property",
          targetId,
          undefined,
        ),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "SHARE_CHANNEL_REQUIRED",
      });

      expect(mocks.Share.create).not.toHaveBeenCalled();
    });

    it("should reject when the channel is an empty string", async () => {
      await expect(
        createShare(
          userId,
          "Property",
          targetId,
          "",
        ),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "SHARE_CHANNEL_REQUIRED",
      });

      expect(mocks.Share.create).not.toHaveBeenCalled();
    });

    it("should reject when the user is inactive", async () => {
      mocks.findActiveUserOrThrow.mockRejectedValue(
        new Error("User is not active"),
      );

      await expect(
        createShare(
          userId,
          "Property",
          targetId,
          "whatsapp",
        ),
      ).rejects.toThrow("User is not active");

      expect(mocks.findSocialTargetOrThrow).not.toHaveBeenCalled();
      expect(mocks.Share.create).not.toHaveBeenCalled();
    });

    it("should reject when the target does not exist", async () => {
      mocks.findSocialTargetOrThrow.mockRejectedValue(
        new Error("Target not found"),
      );

      await expect(
        createShare(
          userId,
          "Property",
          targetId,
          "whatsapp",
        ),
      ).rejects.toThrow("Target not found");

      expect(mocks.Share.create).not.toHaveBeenCalled();
    });

    it("should propagate database errors", async () => {
      mocks.Share.create.mockRejectedValue(
        new Error("Database error"),
      );

      await expect(
        createShare(
          userId,
          "Property",
          targetId,
          "whatsapp",
        ),
      ).rejects.toThrow("Database error");
    });
  });

  // ---------------------------------------------------------------------------
  // Get Shares
  // ---------------------------------------------------------------------------

  describe("getShares", () => {
    it("should retrieve shares belonging to a target", async () => {
      const shares = [
        {
          _id: new mongoose.Types.ObjectId(),
          user: userId,
          channel: "whatsapp",
        },
      ];

      const query = createFindQuery(shares);

      mocks.Share.find.mockReturnValue(query);
      mocks.Share.countDocuments.mockResolvedValue(1);

      const result = await getShares(
        "Property",
        targetId,
      );

      expect(
        mocks.findSocialTargetOrThrow,
      ).toHaveBeenCalledWith("Property", targetId);

      expect(mocks.Share.find).toHaveBeenCalledWith({
        target_type: "Property",
        target_id: targetId,
      });

      expect(query.populate).toHaveBeenCalledWith({
        path: "user",
        select: "display_name avatar account_status",
      });

      expect(query.sort).toHaveBeenCalledWith({
        createdAt: -1,
        _id: -1,
      });

      expect(result.data).toBe(shares);

      expect(result.pagination).toEqual({
        page: 1,
        limit: 20,
        total: 1,
        totalPages: 1,
      });
    });

    it("should apply pagination options", async () => {
      const query = createFindQuery([]);

      mocks.Share.find.mockReturnValue(query);
      mocks.Share.countDocuments.mockResolvedValue(12);

      const result = await getShares(
        "Property",
        targetId,
        {
          page: 2,
          limit: 5,
        },
      );

      expect(query.skip).toHaveBeenCalledWith(5);
      expect(query.limit).toHaveBeenCalledWith(5);

      expect(result.pagination).toEqual({
        page: 2,
        limit: 5,
        total: 12,
        totalPages: 3,
      });
    });

    it("should use default pagination values", async () => {
      const query = createFindQuery([]);

      mocks.Share.find.mockReturnValue(query);
      mocks.Share.countDocuments.mockResolvedValue(0);

      const result = await getShares(
        "Property",
        targetId,
        {},
      );

      expect(query.skip).toHaveBeenCalledWith(0);
      expect(query.limit).toHaveBeenCalledWith(20);

      expect(result.pagination.page).toBe(1);
      expect(result.pagination.limit).toBe(20);
    });

    it("should enforce the maximum pagination limit", async () => {
      const query = createFindQuery([]);

      mocks.Share.find.mockReturnValue(query);
      mocks.Share.countDocuments.mockResolvedValue(0);

      const result = await getShares(
        "Property",
        targetId,
        {
          page: 1,
          limit: 500,
        },
      );

      expect(query.limit).toHaveBeenCalledWith(100);
      expect(result.pagination.limit).toBe(100);
    });

    it("should return zero total pages when no shares exist", async () => {
      const query = createFindQuery([]);

      mocks.Share.find.mockReturnValue(query);
      mocks.Share.countDocuments.mockResolvedValue(0);

      const result = await getShares(
        "Property",
        targetId,
      );

      expect(result.data).toEqual([]);

      expect(result.pagination).toEqual({
        page: 1,
        limit: 20,
        total: 0,
        totalPages: 0,
      });
    });

    it("should reject when the target does not exist", async () => {
      mocks.findSocialTargetOrThrow.mockRejectedValue(
        new Error("Target not found"),
      );

      await expect(
        getShares("Property", targetId),
      ).rejects.toThrow("Target not found");

      expect(mocks.Share.find).not.toHaveBeenCalled();
      expect(mocks.Share.countDocuments).not.toHaveBeenCalled();
    });

    it("should propagate database errors", async () => {
      const query = createFindQuery([]);

      query.lean.mockRejectedValue(
        new Error("Database error"),
      );

      mocks.Share.find.mockReturnValue(query);
      mocks.Share.countDocuments.mockResolvedValue(0);

      await expect(
        getShares("Property", targetId),
      ).rejects.toThrow("Database error");
    });
  });

  // ---------------------------------------------------------------------------
  // Get Share Count
  // ---------------------------------------------------------------------------

  describe("getShareCount", () => {
    it("should return the total number of shares", async () => {
      mocks.Share.countDocuments.mockResolvedValue(25);

      const result = await getShareCount(
        "Property",
        targetId,
      );

      expect(
        mocks.findSocialTargetOrThrow,
      ).toHaveBeenCalledWith("Property", targetId);

      expect(mocks.Share.countDocuments).toHaveBeenCalledWith({
        target_type: "Property",
        target_id: targetId,
      });

      expect(result).toBe(25);
    });

    it("should return zero when no shares exist", async () => {
      mocks.Share.countDocuments.mockResolvedValue(0);

      const result = await getShareCount(
        "Property",
        targetId,
      );

      expect(result).toBe(0);
    });

    it("should reject when the target does not exist", async () => {
      mocks.findSocialTargetOrThrow.mockRejectedValue(
        new Error("Target not found"),
      );

      await expect(
        getShareCount("Property", targetId),
      ).rejects.toThrow("Target not found");

      expect(
        mocks.Share.countDocuments,
      ).not.toHaveBeenCalled();
    });

    it("should propagate database errors", async () => {
      mocks.Share.countDocuments.mockRejectedValue(
        new Error("Count failed"),
      );

      await expect(
        getShareCount("Property", targetId),
      ).rejects.toThrow("Count failed");
    });
  });
});
