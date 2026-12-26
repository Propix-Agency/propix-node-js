
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  favoriteCreate,
  favoriteFindOneAndDelete,
  favoriteExists,
  favoriteFind,
  favoriteCountDocuments,
  normalizeObjectId,
  getSocialTargetModel,
  findActiveUserOrThrow,
  findSocialTargetOrThrow,
} = vi.hoisted(() => ({
  favoriteCreate: vi.fn(),
  favoriteFindOneAndDelete: vi.fn(),
  favoriteExists: vi.fn(),
  favoriteFind: vi.fn(),
  favoriteCountDocuments: vi.fn(),
  normalizeObjectId: vi.fn(),
  getSocialTargetModel: vi.fn(),
  findActiveUserOrThrow: vi.fn(),
  findSocialTargetOrThrow: vi.fn(),
}));

vi.mock("../../models/social/favorite.model.js", () => ({
  default: {
    create: favoriteCreate,
    findOneAndDelete: favoriteFindOneAndDelete,
    exists: favoriteExists,
    find: favoriteFind,
    countDocuments: favoriteCountDocuments,
  },
}));

vi.mock("./social.helpers.js", () => ({
  normalizeObjectId,
  getSocialTargetModel,
  findActiveUserOrThrow,
  findSocialTargetOrThrow,
}));

import {
  addFavorite,
  removeFavorite,
  isFavorite,
  getFavorites,
} from "./favorite.service.js";

describe("Favorite Service", () => {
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

  describe("addFavorite", () => {
    it("should add a target to favorites", async () => {
      const expected = {
        user: userId,
        target_type: targetType,
        target_id: targetId,
      };

      favoriteCreate.mockResolvedValue(expected);

      const result = await addFavorite(
        userId,
        targetType,
        targetId,
      );

      expect(findActiveUserOrThrow).toHaveBeenCalledWith(userId);

      expect(findSocialTargetOrThrow).toHaveBeenCalledWith(
        targetType,
        targetId,
      );

      expect(favoriteCreate).toHaveBeenCalledWith({
        user: userId,
        target_type: targetType,
        target_id: targetId,
      });

      expect(result).toBe(expected);
    });

    it("should support Service targets", async () => {
      favoriteCreate.mockResolvedValue({});

      await addFavorite(userId, "Service", targetId);

      expect(findSocialTargetOrThrow).toHaveBeenCalledWith(
        "Service",
        targetId,
      );

      expect(favoriteCreate).toHaveBeenCalledWith({
        user: userId,
        target_type: "Service",
        target_id: targetId,
      });
    });

    it("should support Post targets", async () => {
      favoriteCreate.mockResolvedValue({});

      await addFavorite(userId, "Post", targetId);

      expect(findSocialTargetOrThrow).toHaveBeenCalledWith(
        "Post",
        targetId,
      );

      expect(favoriteCreate).toHaveBeenCalledWith({
        user: userId,
        target_type: "Post",
        target_id: targetId,
      });
    });

    it("should reject an existing favorite", async () => {
      favoriteCreate.mockRejectedValue({ code: 11000 });

      await expect(
        addFavorite(userId, targetType, targetId),
      ).rejects.toMatchObject({
        statusCode: 409,
        code: "FAVORITE_ALREADY_EXISTS",
      });
    });

    it("should propagate unexpected database errors", async () => {
      const error = new Error("Database failure");

      favoriteCreate.mockRejectedValue(error);

      await expect(
        addFavorite(userId, targetType, targetId),
      ).rejects.toBe(error);
    });

    it("should not create a favorite for an inactive user", async () => {
      const error = new Error("Inactive user");

      findActiveUserOrThrow.mockRejectedValue(error);

      await expect(
        addFavorite(userId, targetType, targetId),
      ).rejects.toBe(error);

      expect(favoriteCreate).not.toHaveBeenCalled();
    });

    it("should not create a favorite for a missing target", async () => {
      const error = new Error("Target not found");

      findSocialTargetOrThrow.mockRejectedValue(error);

      await expect(
        addFavorite(userId, targetType, targetId),
      ).rejects.toBe(error);

      expect(favoriteCreate).not.toHaveBeenCalled();
    });
  });

  describe("removeFavorite", () => {
    it("should remove an existing favorite", async () => {
      const expected = {
        user: userId,
        target_type: targetType,
        target_id: targetId,
      };

      favoriteFindOneAndDelete.mockResolvedValue(expected);

      const result = await removeFavorite(
        userId,
        targetType,
        targetId,
      );

      expect(getSocialTargetModel).toHaveBeenCalledWith(targetType);

      expect(favoriteFindOneAndDelete).toHaveBeenCalledWith({
        user: userId,
        target_type: targetType,
        target_id: targetId,
      });

      expect(result).toBe(expected);
    });

    it("should throw NotFound when the favorite does not exist", async () => {
      favoriteFindOneAndDelete.mockResolvedValue(null);

      await expect(
        removeFavorite(userId, targetType, targetId),
      ).rejects.toMatchObject({
        statusCode: 404,
        code: "NOT_FOUND",
      });
    });

    it("should propagate database errors", async () => {
      const error = new Error("Database failure");

      favoriteFindOneAndDelete.mockRejectedValue(error);

      await expect(
        removeFavorite(userId, targetType, targetId),
      ).rejects.toBe(error);
    });
  });

  describe("isFavorite", () => {
    it("should return true when the favorite exists", async () => {
      favoriteExists.mockResolvedValue({
        _id: "favorite-id",
      });

      await expect(
        isFavorite(userId, targetType, targetId),
      ).resolves.toBe(true);

      expect(favoriteExists).toHaveBeenCalledWith({
        user: userId,
        target_type: targetType,
        target_id: targetId,
      });
    });

    it("should return false when the favorite does not exist", async () => {
      favoriteExists.mockResolvedValue(null);

      await expect(
        isFavorite(userId, targetType, targetId),
      ).resolves.toBe(false);
    });
  });

  describe("getFavorites", () => {
    function mockFindQuery(data) {
      const query = {
        populate: vi.fn().mockReturnThis(),
        sort: vi.fn().mockReturnThis(),
        skip: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        lean: vi.fn().mockResolvedValue(data),
      };

      favoriteFind.mockReturnValue(query);

      return query;
    }

    it("should return favorites with pagination", async () => {
      const data = [{ user: userId, target_type: targetType }];

      mockFindQuery(data);
      favoriteCountDocuments.mockResolvedValue(1);

      const result = await getFavorites(userId);

      expect(favoriteFind).toHaveBeenCalledWith({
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
      favoriteCountDocuments.mockResolvedValue(0);

      await getFavorites(userId);

      expect(query.populate).toHaveBeenCalledWith({
        path: "target_id",
      });
    });

    it("should apply pagination options", async () => {
      const query = mockFindQuery([]);
      favoriteCountDocuments.mockResolvedValue(25);

      const result = await getFavorites(userId, {
        page: 2,
        limit: 10,
      });

      expect(query.skip).toHaveBeenCalledWith(10);
      expect(query.limit).toHaveBeenCalledWith(10);

      expect(result.pagination.totalPages).toBe(3);
    });

    it("should cap the maximum page size at 100", async () => {
      const query = mockFindQuery([]);
      favoriteCountDocuments.mockResolvedValue(0);

      await getFavorites(userId, {
        limit: 500,
      });

      expect(query.limit).toHaveBeenCalledWith(100);
    });

    it("should use default pagination for infinite values", async () => {
      const query = mockFindQuery([]);
      favoriteCountDocuments.mockResolvedValue(0);

      const result = await getFavorites(userId, {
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
      favoriteCountDocuments.mockResolvedValue(0);

      await getFavorites(userId);

      expect(findActiveUserOrThrow).toHaveBeenCalledWith(userId);
    });

    it("should return zero total pages when no favorites exist", async () => {
      mockFindQuery([]);
      favoriteCountDocuments.mockResolvedValue(0);

      const result = await getFavorites(userId);

      expect(result.pagination.totalPages).toBe(0);
    });
  });
});
