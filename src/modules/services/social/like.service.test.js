
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  likeCreate,
  likeFindOneAndDelete,
  likeExists,
  likeFind,
  likeCountDocuments,
  normalizeObjectId,
  getSocialTargetModel,
  findActiveUserOrThrow,
  findSocialTargetOrThrow,
} = vi.hoisted(() => ({
  likeCreate: vi.fn(),
  likeFindOneAndDelete: vi.fn(),
  likeExists: vi.fn(),
  likeFind: vi.fn(),
  likeCountDocuments: vi.fn(),
  normalizeObjectId: vi.fn(),
  getSocialTargetModel: vi.fn(),
  findActiveUserOrThrow: vi.fn(),
  findSocialTargetOrThrow: vi.fn(),
}));

vi.mock("../../models/social/like.model.js", () => ({
  default: {
    create: likeCreate,
    findOneAndDelete: likeFindOneAndDelete,
    exists: likeExists,
    find: likeFind,
    countDocuments: likeCountDocuments,
  },
}));

vi.mock("./social.helpers.js", () => ({
  normalizeObjectId,
  getSocialTargetModel,
  findActiveUserOrThrow,
  findSocialTargetOrThrow,
}));

import {
  addLike,
  removeLike,
  isLiked,
  getLikes,
} from "./like.service.js";

describe("Like Service", () => {
  const userId = "507f1f77bcf86cd799439011";
  const targetId = "507f1f77bcf86cd799439012";
  const targetType = "Property";

  const target = {
    _id: targetId,
  };

  beforeEach(() => {
    vi.clearAllMocks();

    normalizeObjectId.mockImplementation((value) => value);

    getSocialTargetModel.mockReturnValue({});

    findActiveUserOrThrow.mockResolvedValue({
      _id: userId,
    });

    findSocialTargetOrThrow.mockResolvedValue(target);
  });

  describe("addLike", () => {
    it("should add a like to a target", async () => {
      const expected = {
        user: userId,
        target_type: targetType,
        target_id: targetId,
      };

      likeCreate.mockResolvedValue(expected);

      const result = await addLike(
        userId,
        targetType,
        targetId,
      );

      expect(findActiveUserOrThrow).toHaveBeenCalledWith(userId);

      expect(findSocialTargetOrThrow).toHaveBeenCalledWith(
        targetType,
        targetId,
      );

      expect(likeCreate).toHaveBeenCalledWith({
        user: userId,
        target_type: targetType,
        target_id: targetId,
      });

      expect(result).toBe(expected);
    });

    it("should support Service targets", async () => {
      likeCreate.mockResolvedValue({});

      await addLike(userId, "Service", targetId);

      expect(likeCreate).toHaveBeenCalledWith({
        user: userId,
        target_type: "Service",
        target_id: targetId,
      });
    });

    it("should support Post targets", async () => {
      likeCreate.mockResolvedValue({});

      await addLike(userId, "Post", targetId);

      expect(likeCreate).toHaveBeenCalledWith({
        user: userId,
        target_type: "Post",
        target_id: targetId,
      });
    });

    it("should reject an existing like", async () => {
      likeCreate.mockRejectedValue({ code: 11000 });

      await expect(
        addLike(userId, targetType, targetId),
      ).rejects.toMatchObject({
        statusCode: 409,
        code: "LIKE_ALREADY_EXISTS",
      });
    });

    it("should propagate unexpected database errors", async () => {
      const error = new Error("Database failure");

      likeCreate.mockRejectedValue(error);

      await expect(
        addLike(userId, targetType, targetId),
      ).rejects.toBe(error);
    });

    it("should not create a like for an inactive user", async () => {
      const error = new Error("Inactive user");

      findActiveUserOrThrow.mockRejectedValue(error);

      await expect(
        addLike(userId, targetType, targetId),
      ).rejects.toBe(error);

      expect(likeCreate).not.toHaveBeenCalled();
    });

    it("should not create a like for a missing target", async () => {
      const error = new Error("Target not found");

      findSocialTargetOrThrow.mockRejectedValue(error);

      await expect(
        addLike(userId, targetType, targetId),
      ).rejects.toBe(error);

      expect(likeCreate).not.toHaveBeenCalled();
    });
  });

  describe("removeLike", () => {
    it("should remove an existing like", async () => {
      const expected = {
        user: userId,
        target_type: targetType,
        target_id: targetId,
      };

      likeFindOneAndDelete.mockResolvedValue(expected);

      const result = await removeLike(
        userId,
        targetType,
        targetId,
      );

      expect(getSocialTargetModel).toHaveBeenCalledWith(targetType);

      expect(likeFindOneAndDelete).toHaveBeenCalledWith({
        user: userId,
        target_type: targetType,
        target_id: targetId,
      });

      expect(result).toBe(expected);
    });

    it("should throw NotFound when the like does not exist", async () => {
      likeFindOneAndDelete.mockResolvedValue(null);

      await expect(
        removeLike(userId, targetType, targetId),
      ).rejects.toMatchObject({
        statusCode: 404,
        code: "NOT_FOUND",
      });
    });

    it("should propagate database errors", async () => {
      const error = new Error("Database failure");

      likeFindOneAndDelete.mockRejectedValue(error);

      await expect(
        removeLike(userId, targetType, targetId),
      ).rejects.toBe(error);
    });
  });

  describe("isLiked", () => {
    it("should return true when the like exists", async () => {
      likeExists.mockResolvedValue({
        _id: "like-id",
      });

      await expect(
        isLiked(userId, targetType, targetId),
      ).resolves.toBe(true);

      expect(likeExists).toHaveBeenCalledWith({
        user: userId,
        target_type: targetType,
        target_id: targetId,
      });
    });

    it("should return false when the like does not exist", async () => {
      likeExists.mockResolvedValue(null);

      await expect(
        isLiked(userId, targetType, targetId),
      ).resolves.toBe(false);
    });
  });

  describe("getLikes", () => {
    function mockFindQuery(data) {
      const query = {
        populate: vi.fn().mockReturnThis(),
        sort: vi.fn().mockReturnThis(),
        skip: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        lean: vi.fn().mockResolvedValue(data),
      };

      likeFind.mockReturnValue(query);

      return query;
    }

    it("should return likes with pagination", async () => {
      const data = [{ user: userId, target_type: targetType }];

      mockFindQuery(data);
      likeCountDocuments.mockResolvedValue(1);

      const result = await getLikes(userId);

      expect(likeFind).toHaveBeenCalledWith({
        user: userId,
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

    it("should populate target information", async () => {
      const query = mockFindQuery([]);
      likeCountDocuments.mockResolvedValue(0);

      await getLikes(userId);

      expect(query.populate).toHaveBeenCalledWith({
        path: "target_id",
      });
    });

    it("should apply pagination options", async () => {
      const query = mockFindQuery([]);
      likeCountDocuments.mockResolvedValue(25);

      const result = await getLikes(userId, {
        page: 2,
        limit: 10,
      });

      expect(query.skip).toHaveBeenCalledWith(10);
      expect(query.limit).toHaveBeenCalledWith(10);

      expect(result.pagination.totalPages).toBe(3);
    });

    it("should cap the maximum page size at 100", async () => {
      const query = mockFindQuery([]);
      likeCountDocuments.mockResolvedValue(0);

      await getLikes(userId, {
        limit: 500,
      });

      expect(query.limit).toHaveBeenCalledWith(100);
    });

        it("should use default pagination for infinite values", async () => {
          const query = mockFindQuery([]);
          likeCountDocuments.mockResolvedValue(0);

          const result = await getLikes(userId, {
            page: Infinity,
            limit: Infinity,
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

    it("should validate the requesting user", async () => {
      mockFindQuery([]);
      likeCountDocuments.mockResolvedValue(0);

      await getLikes(userId);

      expect(findActiveUserOrThrow).toHaveBeenCalledWith(userId);
    });

    it("should return zero total pages when no likes exist", async () => {
      mockFindQuery([]);
      likeCountDocuments.mockResolvedValue(0);

      const result = await getLikes(userId);

      expect(result.pagination.totalPages).toBe(0);
    });
  });
});
