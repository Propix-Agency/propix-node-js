import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  blockCreate,
  blockFindOneAndDelete,
  blockExists,
  blockFind,
  blockCountDocuments,
  findActiveUserOrThrow,
  assertDifferentUsers,
  normalizeObjectId,
} = vi.hoisted(() => ({
  blockCreate: vi.fn(),
  blockFindOneAndDelete: vi.fn(),
  blockExists: vi.fn(),
  blockFind: vi.fn(),
  blockCountDocuments: vi.fn(),
  findActiveUserOrThrow: vi.fn(),
  assertDifferentUsers: vi.fn(),
  normalizeObjectId: vi.fn(),
}));

vi.mock("../../models/social/block.model.js", () => ({
  default: {
    create: blockCreate,
    findOneAndDelete: blockFindOneAndDelete,
    exists: blockExists,
    find: blockFind,
    countDocuments: blockCountDocuments,
  },
}));

vi.mock("./social.helpers.js", () => ({
  normalizeObjectId,
  assertDifferentUsers,
  findActiveUserOrThrow,
}));

import {
  blockUser,
  unblockUser,
  isBlocked,
  getBlockedUsers,
} from "./block.service.js";

describe("Block Service", () => {
  const blocker = "507f1f77bcf86cd799439011";
  const blocked = "507f1f77bcf86cd799439012";

  beforeEach(() => {
    vi.clearAllMocks();

    assertDifferentUsers.mockReturnValue({
      firstId: blocker,
      secondId: blocked,
    });

    normalizeObjectId.mockReturnValue(blocker);
    findActiveUserOrThrow.mockResolvedValue({ _id: blocker });
  });

  describe("blockUser", () => {
    it("should create a block relationship", async () => {
      const expected = { blocker, blocked };

      blockCreate.mockResolvedValue(expected);

      const result = await blockUser(blocker, blocked);

      expect(findActiveUserOrThrow).toHaveBeenCalledTimes(2);
      expect(blockCreate).toHaveBeenCalledWith({
        blocker,
        blocked,
      });
      expect(result).toBe(expected);
    });

    it("should reject an existing block relationship", async () => {
      blockCreate.mockRejectedValue({ code: 11000 });

      await expect(blockUser(blocker, blocked)).rejects.toMatchObject({
        statusCode: 409,
        code: "BLOCK_ALREADY_EXISTS",
      });
    });

    it("should propagate unexpected database errors", async () => {
      const error = new Error("Database failure");

      blockCreate.mockRejectedValue(error);

      await expect(blockUser(blocker, blocked)).rejects.toBe(error);
    });

    it("should validate both users before creating the block", async () => {
      blockCreate.mockResolvedValue({});

      await blockUser(blocker, blocked);

      expect(findActiveUserOrThrow).toHaveBeenNthCalledWith(1, blocker);
      expect(findActiveUserOrThrow).toHaveBeenNthCalledWith(2, blocked);
    });

    it("should not create a block if a user is inactive", async () => {
      const error = new Error("Inactive user");

      findActiveUserOrThrow.mockRejectedValueOnce(error);

      await expect(blockUser(blocker, blocked)).rejects.toBe(error);

      expect(blockCreate).not.toHaveBeenCalled();
    });
  });

  describe("unblockUser", () => {
    it("should remove an existing block relationship", async () => {
      const expected = { blocker, blocked };

      blockFindOneAndDelete.mockResolvedValue(expected);

      const result = await unblockUser(blocker, blocked);

      expect(blockFindOneAndDelete).toHaveBeenCalledWith({
        blocker,
        blocked,
      });

      expect(result).toBe(expected);
    });

    it("should throw NotFound when the relationship does not exist", async () => {
      blockFindOneAndDelete.mockResolvedValue(null);

      await expect(unblockUser(blocker, blocked)).rejects.toMatchObject({
        statusCode: 404,
        code: "NOT_FOUND",
      });
    });

    it("should propagate database errors", async () => {
      const error = new Error("Database failure");

      blockFindOneAndDelete.mockRejectedValue(error);

      await expect(unblockUser(blocker, blocked)).rejects.toBe(error);
    });
  });

  describe("isBlocked", () => {
    it("should return true when the block exists", async () => {
      blockExists.mockResolvedValue({ _id: "block-id" });

      await expect(isBlocked(blocker, blocked)).resolves.toBe(true);

      expect(blockExists).toHaveBeenCalledWith({
        blocker,
        blocked,
      });
    });

    it("should return false when the block does not exist", async () => {
      blockExists.mockResolvedValue(null);

      await expect(isBlocked(blocker, blocked)).resolves.toBe(false);
    });
  });

  describe("getBlockedUsers", () => {
    function mockFindQuery(data) {
      const query = {
        populate: vi.fn().mockReturnThis(),
        sort: vi.fn().mockReturnThis(),
        skip: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        lean: vi.fn().mockResolvedValue(data),
      };

      blockFind.mockReturnValue(query);

      return query;
    }

    it("should return blocked users with pagination", async () => {
      const data = [{ blocker, blocked }];

      mockFindQuery(data);
      blockCountDocuments.mockResolvedValue(1);

      const result = await getBlockedUsers(blocker);

      expect(blockFind).toHaveBeenCalledWith({
        blocker,
      });

      expect(result).toEqual({
        data,
        pagination: {
          page: 1,
          limit: 20,
          total: 1,
          totalPages: 1,
        },
      });
    });

    it("should apply the requested pagination", async () => {
      const query = mockFindQuery([]);
      blockCountDocuments.mockResolvedValue(45);

      const result = await getBlockedUsers(blocker, {
        page: 2,
        limit: 10,
      });

      expect(query.skip).toHaveBeenCalledWith(10);
      expect(query.limit).toHaveBeenCalledWith(10);

      expect(result.pagination).toEqual({
        page: 2,
        limit: 10,
        total: 45,
        totalPages: 5,
      });
    });

    it("should cap the maximum page size at 100", async () => {
      const query = mockFindQuery([]);
      blockCountDocuments.mockResolvedValue(0);

      await getBlockedUsers(blocker, {
        limit: 500,
      });

      expect(query.limit).toHaveBeenCalledWith(100);
    });

    it("should validate the requesting user", async () => {
      mockFindQuery([]);
      blockCountDocuments.mockResolvedValue(0);

      await getBlockedUsers(blocker);

      expect(findActiveUserOrThrow).toHaveBeenCalledWith(blocker);
    });

    it("should return zero total pages when no blocks exist", async () => {
      mockFindQuery([]);
      blockCountDocuments.mockResolvedValue(0);

      const result = await getBlockedUsers(blocker);

      expect(result.pagination.totalPages).toBe(0);
    });

    it("should populate blocked user information", async () => {
      const query = mockFindQuery([]);
      blockCountDocuments.mockResolvedValue(0);

      await getBlockedUsers(blocker);

      expect(query.populate).toHaveBeenCalledWith({
        path: "blocked",
        select: "display_name avatar account_status",
      });
    });
  });
});
