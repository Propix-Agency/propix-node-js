
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  followCreate,
  followFindOneAndDelete,
  followExists,
  followFind,
  followCountDocuments,
  assertDifferentUsers,
  findActiveUserOrThrow,
  assertNoBlockBetweenUsers,
  normalizeObjectId,
} = vi.hoisted(() => ({
  followCreate: vi.fn(),
  followFindOneAndDelete: vi.fn(),
  followExists: vi.fn(),
  followFind: vi.fn(),
  followCountDocuments: vi.fn(),
  assertDifferentUsers: vi.fn(),
  findActiveUserOrThrow: vi.fn(),
  assertNoBlockBetweenUsers: vi.fn(),
  normalizeObjectId: vi.fn(),
}));

vi.mock("../../models/social/follow.model.js", () => ({
  default: {
    create: followCreate,
    findOneAndDelete: followFindOneAndDelete,
    exists: followExists,
    find: followFind,
    countDocuments: followCountDocuments,
  },
}));

vi.mock("./social.helpers.js", () => ({
  assertDifferentUsers,
  findActiveUserOrThrow,
  assertNoBlockBetweenUsers,
  normalizeObjectId,
}));

import {
  followUser,
  unfollowUser,
  isFollowing,
  getFollowers,
  getFollowing,
} from "./follow.service.js";

describe("Follow Service", () => {
  const follower = "507f1f77bcf86cd799439011";
  const following = "507f1f77bcf86cd799439012";

  beforeEach(() => {
    vi.clearAllMocks();

    assertDifferentUsers.mockReturnValue({
      firstId: follower,
      secondId: following,
    });

    normalizeObjectId.mockImplementation((value) => value);
    findActiveUserOrThrow.mockResolvedValue({ _id: follower });
    assertNoBlockBetweenUsers.mockResolvedValue(true);
  });

  describe("followUser", () => {
    it("should create a follow relationship", async () => {
      const expected = { follower, following };

      followCreate.mockResolvedValue(expected);

      const result = await followUser(follower, following);

      expect(findActiveUserOrThrow).toHaveBeenCalledTimes(2);
      expect(assertNoBlockBetweenUsers).toHaveBeenCalledWith(
        follower,
        following,
      );
      expect(followCreate).toHaveBeenCalledWith({
        follower,
        following,
      });
      expect(result).toBe(expected);
    });

    it("should reject an existing follow relationship", async () => {
      followCreate.mockRejectedValue({ code: 11000 });

      await expect(followUser(follower, following)).rejects.toMatchObject({
        statusCode: 409,
        code: "FOLLOW_ALREADY_EXISTS",
      });
    });

    it("should propagate unexpected database errors", async () => {
      const error = new Error("Database failure");
      followCreate.mockRejectedValue(error);

      await expect(followUser(follower, following)).rejects.toBe(error);
    });

    it("should not create a follow relationship if a user is inactive", async () => {
      const error = new Error("Inactive user");

      findActiveUserOrThrow.mockRejectedValueOnce(error);

      await expect(followUser(follower, following)).rejects.toBe(error);

      expect(followCreate).not.toHaveBeenCalled();
    });

    it("should not create a follow relationship when a block exists", async () => {
      const error = new Error("Blocked interaction");

      assertNoBlockBetweenUsers.mockRejectedValue(error);

      await expect(followUser(follower, following)).rejects.toBe(error);

      expect(followCreate).not.toHaveBeenCalled();
    });
  });

  describe("unfollowUser", () => {
    it("should remove an existing follow relationship", async () => {
      const expected = { follower, following };

      followFindOneAndDelete.mockResolvedValue(expected);

      const result = await unfollowUser(follower, following);

      expect(followFindOneAndDelete).toHaveBeenCalledWith({
        follower,
        following,
      });

      expect(result).toBe(expected);
    });

    it("should throw NotFound when the relationship does not exist", async () => {
      followFindOneAndDelete.mockResolvedValue(null);

      await expect(
        unfollowUser(follower, following),
      ).rejects.toMatchObject({
        statusCode: 404,
        code: "NOT_FOUND",
      });
    });

    it("should propagate database errors", async () => {
      const error = new Error("Database failure");

      followFindOneAndDelete.mockRejectedValue(error);

      await expect(
        unfollowUser(follower, following),
      ).rejects.toBe(error);
    });
  });

  describe("isFollowing", () => {
    it("should return true when the relationship exists", async () => {
      followExists.mockResolvedValue({ _id: "follow-id" });

      await expect(
        isFollowing(follower, following),
      ).resolves.toBe(true);
    });

    it("should return false when the relationship does not exist", async () => {
      followExists.mockResolvedValue(null);

      await expect(
        isFollowing(follower, following),
      ).resolves.toBe(false);
    });
  });

  describe("getFollowers", () => {
    function mockFindQuery(data) {
      const query = {
        populate: vi.fn().mockReturnThis(),
        sort: vi.fn().mockReturnThis(),
        skip: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        lean: vi.fn().mockResolvedValue(data),
      };

      followFind.mockReturnValue(query);

      return query;
    }

    it("should return followers with pagination", async () => {
      const data = [{ follower }];

      mockFindQuery(data);
      followCountDocuments.mockResolvedValue(1);

      const result = await getFollowers(following);

      expect(followFind).toHaveBeenCalledWith({ following });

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

    it("should populate follower information", async () => {
      const query = mockFindQuery([]);
      followCountDocuments.mockResolvedValue(0);

      await getFollowers(following);

      expect(query.populate).toHaveBeenCalledWith({
        path: "follower",
        select: "display_name avatar account_status",
      });
    });

    it("should apply pagination options", async () => {
      const query = mockFindQuery([]);
      followCountDocuments.mockResolvedValue(25);

      const result = await getFollowers(following, {
        page: 2,
        limit: 10,
      });

      expect(query.skip).toHaveBeenCalledWith(10);
      expect(query.limit).toHaveBeenCalledWith(10);
      expect(result.pagination.totalPages).toBe(3);
    });

        it("should prevent fractional pagination values from becoming zero", async () => {
          const query = mockFindQuery([]);
          followCountDocuments.mockResolvedValue(0);

          const result = await getFollowers(following, {
            page: 0.5,
            limit: 0.5,
          });

          expect(query.skip).toHaveBeenCalledWith(0);
          expect(query.limit).toHaveBeenCalledWith(20);

          expect(result.pagination).toEqual({
            page: 1,
            limit: 20,
            total: 0,
            totalPages: 0,
          });
        });
  });

  describe("getFollowing", () => {
    function mockFindQuery(data) {
      const query = {
        populate: vi.fn().mockReturnThis(),
        sort: vi.fn().mockReturnThis(),
        skip: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        lean: vi.fn().mockResolvedValue(data),
      };

      followFind.mockReturnValue(query);

      return query;
    }

    it("should return following users with pagination", async () => {
      const data = [{ following }];

      mockFindQuery(data);
      followCountDocuments.mockResolvedValue(1);

      const result = await getFollowing(follower);

      expect(followFind).toHaveBeenCalledWith({ follower });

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

    it("should populate following user information", async () => {
      const query = mockFindQuery([]);
      followCountDocuments.mockResolvedValue(0);

      await getFollowing(follower);

      expect(query.populate).toHaveBeenCalledWith({
        path: "following",
        select: "display_name avatar account_status",
      });
    });

    it("should cap the maximum page size at 100", async () => {
      const query = mockFindQuery([]);
      followCountDocuments.mockResolvedValue(0);

      await getFollowing(follower, {
        limit: 500,
      });

      expect(query.limit).toHaveBeenCalledWith(100);
    });

    it("should validate the requesting user", async () => {
      mockFindQuery([]);
      followCountDocuments.mockResolvedValue(0);

      await getFollowing(follower);

      expect(findActiveUserOrThrow).toHaveBeenCalledWith(follower);
    });
  });
});
