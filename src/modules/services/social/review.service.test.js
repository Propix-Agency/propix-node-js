
import { beforeEach, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  findById: vi.fn(),
  find: vi.fn(),
  countDocuments: vi.fn(),

  findActiveUserOrThrow: vi.fn(),
  findSocialTargetOrThrow: vi.fn(),
}));

vi.mock("../../models/social/review.model.js", () => ({
  default: {
    create: mocks.create,
    findById: mocks.findById,
    find: mocks.find,
    countDocuments: mocks.countDocuments,
  },

  REVIEW_TARGET_TYPES: ["User", "Property", "Service", "Post"],
  REVIEW_STATUSES: ["pending", "published", "hidden", "rejected"],
}));

vi.mock("./social.helpers.js", () => ({
  normalizeObjectId: vi.fn(
    (value) => new mongoose.Types.ObjectId(value)
  ),

  findActiveUserOrThrow: mocks.findActiveUserOrThrow,
  findSocialTargetOrThrow: mocks.findSocialTargetOrThrow,
}));

import {
  createReview,
  updateReview,
  deleteReview,
  updateReviewStatus,
  getReviewById,
  getMyReviews,
  getTargetReviews,
  getReviews,
} from "./review.service.js";

// -----------------------------------------------------------------------------
// Test Helpers
// -----------------------------------------------------------------------------

const createQuery = (result) => ({
  session: vi.fn().mockReturnThis(),
  populate: vi.fn().mockReturnThis(),
  sort: vi.fn().mockReturnThis(),
  skip: vi.fn().mockReturnThis(),
  limit: vi.fn().mockReturnThis(),

  then(resolve, reject) {
    return Promise.resolve(result).then(resolve, reject);
  },
});

const createId = () => new mongoose.Types.ObjectId();

const createReviewDocument = (overrides = {}) => ({
  _id: createId(),
  user: createId(),
  targetType: "Property",
  targetId: createId(),
  rating: 5,
  content: "Excellent property.",
  status: "pending",
  createdAt: new Date(),
  updatedAt: new Date(),

  save: vi.fn().mockResolvedValue(undefined),
  deleteOne: vi.fn().mockResolvedValue(undefined),

  ...overrides,
});

const createPaginationResult = (result = []) => {
  const query = createQuery(result);

  return query;
};

const expectAppError = async (promise, status, code) => {
  await expect(promise).rejects.toMatchObject({
    statusCode: status,
    code,
  });
};

// -----------------------------------------------------------------------------
// Review Service
// -----------------------------------------------------------------------------

describe("Review Service", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.findActiveUserOrThrow.mockResolvedValue({
      _id: createId(),
    });

    mocks.findSocialTargetOrThrow.mockResolvedValue({
      _id: createId(),
    });

    mocks.create.mockResolvedValue(createReviewDocument());

    mocks.findById.mockImplementation(() =>
      createQuery(createReviewDocument())
    );

    mocks.find.mockImplementation(() =>
      createPaginationResult([])
    );

    mocks.countDocuments.mockResolvedValue(0);
  });

  // ---------------------------------------------------------------------------
  // createReview
  // ---------------------------------------------------------------------------

  describe("createReview", () => {
    it("should create a valid review", async () => {
      const userId = createId();
      const targetId = createId();
      const review = createReviewDocument();

      mocks.create.mockResolvedValue(review);

      const result = await createReview(userId, {
        targetType: "Property",
        targetId,
        rating: 5,
        content: "Excellent property.",
      });

      expect(result).toBe(review);

      expect(mocks.findActiveUserOrThrow).toHaveBeenCalledWith(
        expect.any(mongoose.Types.ObjectId)
      );

      expect(mocks.findSocialTargetOrThrow).toHaveBeenCalledWith(
        "Property",
        expect.any(mongoose.Types.ObjectId)
      );

      expect(mocks.create).toHaveBeenCalledWith({
        user: expect.any(mongoose.Types.ObjectId),
        targetType: "Property",
        targetId: expect.any(mongoose.Types.ObjectId),
        rating: 5,
        content: "Excellent property.",
      });
    });

    it.each(["User", "Property", "Service", "Post"])(
      "should support %s target type",
      async (targetType) => {
        const userId = createId();
        const targetId = createId();

        await createReview(userId, {
          targetType,
          targetId,
          rating: 4,
        });

        expect(mocks.findSocialTargetOrThrow).toHaveBeenCalledWith(
          targetType,
          expect.any(mongoose.Types.ObjectId)
        );
      }
    );

    it("should use empty content by default", async () => {
      await createReview(createId(), {
        targetType: "Property",
        targetId: createId(),
        rating: 5,
      });

      expect(mocks.create).toHaveBeenCalledWith(
        expect.objectContaining({
          content: "",
        })
      );
    });

    it("should reject an invalid target type", async () => {
      await expectAppError(
        createReview(createId(), {
          targetType: "Comment",
          targetId: createId(),
          rating: 5,
        }),
        400,
        "INVALID_TARGET_TYPE"
      );

      expect(mocks.create).not.toHaveBeenCalled();
    });

    it.each([0, 6, -1, 1.5, "5", null])(
      "should reject invalid rating: %s",
      async (rating) => {
        await expectAppError(
          createReview(createId(), {
            targetType: "Property",
            targetId: createId(),
            rating,
          }),
          400,
          "INVALID_REVIEW_RATING"
        );

        expect(mocks.create).not.toHaveBeenCalled();
      }
    );

    it.each([1, 2, 3, 4, 5])(
      "should accept rating %i",
      async (rating) => {
        await createReview(createId(), {
          targetType: "Property",
          targetId: createId(),
          rating,
        });

        expect(mocks.create).toHaveBeenCalled();
      }
    );

    it("should reject non-string content", async () => {
      await expectAppError(
        createReview(createId(), {
          targetType: "Property",
          targetId: createId(),
          rating: 5,
          content: 123,
        }),
        400,
        "INVALID_REVIEW_CONTENT"
      );
    });

    it("should reject content longer than 2000 characters", async () => {
      await expectAppError(
        createReview(createId(), {
          targetType: "Property",
          targetId: createId(),
          rating: 5,
          content: "a".repeat(2001),
        }),
        400,
        "INVALID_REVIEW_CONTENT"
      );
    });

    it("should accept content with exactly 2000 characters", async () => {
      await createReview(createId(), {
        targetType: "Property",
        targetId: createId(),
        rating: 5,
        content: "a".repeat(2000),
      });

      expect(mocks.create).toHaveBeenCalled();
    });

    it("should verify that the user is active", async () => {
      const userId = createId();

      await createReview(userId, {
        targetType: "Property",
        targetId: createId(),
        rating: 5,
      });

      expect(mocks.findActiveUserOrThrow).toHaveBeenCalledTimes(1);
    });

    it("should reject reviewing a non-existing target", async () => {
      mocks.findSocialTargetOrThrow.mockRejectedValueOnce(
        new Error("Target not found")
      );

      await expect(
        createReview(createId(), {
          targetType: "Property",
          targetId: createId(),
          rating: 5,
        })
      ).rejects.toThrow("Target not found");

      expect(mocks.create).not.toHaveBeenCalled();
    });

    it("should prevent a user from reviewing themselves", async () => {
      const userId = createId();

      await expectAppError(
        createReview(userId, {
          targetType: "User",
          targetId: userId,
          rating: 5,
        }),
        400,
        "SELF_REVIEW_NOT_ALLOWED"
      );

      expect(mocks.findSocialTargetOrThrow).not.toHaveBeenCalled();
      expect(mocks.create).not.toHaveBeenCalled();
    });

    it("should allow reviewing another user", async () => {
      await createReview(createId(), {
        targetType: "User",
        targetId: createId(),
        rating: 5,
      });

      expect(mocks.create).toHaveBeenCalled();
    });

    it("should prevent duplicate reviews", async () => {
      mocks.create.mockRejectedValueOnce({
        code: 11000,
      });

      await expectAppError(
        createReview(createId(), {
          targetType: "Property",
          targetId: createId(),
          rating: 5,
        }),
        409,
        "REVIEW_ALREADY_EXISTS"
      );
    });

    it("should propagate unexpected database errors", async () => {
      mocks.create.mockRejectedValueOnce(
        new Error("Database failure")
      );

      await expect(
        createReview(createId(), {
          targetType: "Property",
          targetId: createId(),
          rating: 5,
        })
      ).rejects.toThrow("Database failure");
    });
  });

  // ---------------------------------------------------------------------------
  // updateReview
  // ---------------------------------------------------------------------------

  describe("updateReview", () => {
    it("should update review rating", async () => {
      const userId = createId();
      const review = createReviewDocument({
        user: userId,
      });

      mocks.findById.mockReturnValueOnce(createQuery(review));

      const result = await updateReview(
        review._id,
        userId,
        { rating: 3 }
      );

      expect(result.rating).toBe(3);
      expect(review.save).toHaveBeenCalledTimes(1);
    });

    it("should update review content", async () => {
      const userId = createId();
      const review = createReviewDocument({
        user: userId,
      });

      mocks.findById.mockReturnValueOnce(createQuery(review));

      await updateReview(review._id, userId, {
        content: "Updated review.",
      });

      expect(review.content).toBe("Updated review.");
      expect(review.save).toHaveBeenCalledTimes(1);
    });

    it("should propagate database errors when saving an updated review", async () => {
      const userId = createId();
      const review = createReviewDocument({
        user: userId,
      });

      const databaseError = new Error("Database save failed.");

      review.save.mockRejectedValueOnce(databaseError);

      mocks.findById.mockReturnValueOnce(createQuery(review));

      await expect(
        updateReview(review._id, userId, {
          rating: 4,
        }),
      ).rejects.toBe(databaseError);

      expect(review.save).toHaveBeenCalledTimes(1);
    });

    it("should update rating and content together", async () => {
      const userId = createId();
      const review = createReviewDocument({
        user: userId,
      });

      mocks.findById.mockReturnValueOnce(createQuery(review));

      await updateReview(review._id, userId, {
        rating: 4,
        content: "Updated review.",
      });

      expect(review.rating).toBe(4);
      expect(review.content).toBe("Updated review.");
      expect(review.save).toHaveBeenCalledTimes(1);
    });

    it("should return the updated review", async () => {
      const userId = createId();
      const review = createReviewDocument({
        user: userId,
      });

      mocks.findById.mockReturnValueOnce(createQuery(review));

      const result = await updateReview(review._id, userId, {
        rating: 4,
      });

      expect(result).toBe(review);
    });

    it("should reject updates without any fields", async () => {
      const userId = createId();
      const review = createReviewDocument({
        user: userId,
      });

      mocks.findById.mockReturnValueOnce(createQuery(review));

      await expectAppError(
        updateReview(review._id, userId, {}),
        400,
        "EMPTY_REVIEW_UPDATE"
      );

      expect(review.save).not.toHaveBeenCalled();
    });

    it("should reject invalid rating", async () => {
      const userId = createId();
      const review = createReviewDocument({
        user: userId,
      });

      mocks.findById.mockReturnValueOnce(createQuery(review));

      await expectAppError(
        updateReview(review._id, userId, {
          rating: 6,
        }),
        400,
        "INVALID_REVIEW_RATING"
      );

      expect(review.save).not.toHaveBeenCalled();
    });

    it("should reject invalid content", async () => {
      const userId = createId();
      const review = createReviewDocument({
        user: userId,
      });

      mocks.findById.mockReturnValueOnce(createQuery(review));

      await expectAppError(
        updateReview(review._id, userId, {
          content: 123,
        }),
        400,
        "INVALID_REVIEW_CONTENT"
      );

      expect(review.save).not.toHaveBeenCalled();
    });

    it("should reject content longer than 2000 characters", async () => {
      const userId = createId();
      const review = createReviewDocument({
        user: userId,
      });

      mocks.findById.mockReturnValueOnce(createQuery(review));

      await expectAppError(
        updateReview(review._id, userId, {
          content: "a".repeat(2001),
        }),
        400,
        "INVALID_REVIEW_CONTENT"
      );
    });

    it("should reject updates by another user", async () => {
      const review = createReviewDocument();

      mocks.findById.mockReturnValueOnce(createQuery(review));

      await expectAppError(
        updateReview(review._id, createId(), {
          rating: 3,
        }),
        403,
        "REVIEW_FORBIDDEN"
      );

      expect(review.save).not.toHaveBeenCalled();
    });

    it("should reset published review status to pending", async () => {
      const userId = createId();
      const review = createReviewDocument({
        user: userId,
        status: "published",
      });

      mocks.findById.mockReturnValueOnce(createQuery(review));

      await updateReview(review._id, userId, {
        rating: 4,
      });

      expect(review.status).toBe("pending");
      expect(review.save).toHaveBeenCalledTimes(1);
    });

    it("should preserve pending status when updating", async () => {
      const userId = createId();
      const review = createReviewDocument({
        user: userId,
        status: "pending",
      });

      mocks.findById.mockReturnValueOnce(createQuery(review));

      await updateReview(review._id, userId, {
        rating: 4,
      });

      expect(review.status).toBe("pending");
    });

    it("should preserve hidden status when updating", async () => {
      const userId = createId();
      const review = createReviewDocument({
        user: userId,
        status: "hidden",
      });

      mocks.findById.mockReturnValueOnce(createQuery(review));

      await updateReview(review._id, userId, {
        rating: 4,
      });

      expect(review.status).toBe("hidden");
    });

    it("should reject editing rejected reviews", async () => {
      const userId = createId();
      const review = createReviewDocument({
        user: userId,
        status: "rejected",
      });

      mocks.findById.mockReturnValueOnce(createQuery(review));

      await expectAppError(
        updateReview(review._id, userId, {
          rating: 4,
        }),
        400,
        "REVIEW_NOT_EDITABLE"
      );

      expect(review.save).not.toHaveBeenCalled();
    });

    it("should reject updating a non-existing review", async () => {
      mocks.findById.mockReturnValueOnce(createQuery(null));

      await expect(
        updateReview(createId(), createId(), {
          rating: 4,
        })
      ).rejects.toMatchObject({
        statusCode: 404,
      });
    });
  });

  // ---------------------------------------------------------------------------
  // deleteReview
  // ---------------------------------------------------------------------------

  describe("deleteReview", () => {
    it("should delete the owner's review", async () => {
      const userId = createId();
      const review = createReviewDocument({
        user: userId,
      });

      mocks.findById.mockReturnValueOnce(createQuery(review));

      const result = await deleteReview(review._id, userId);

      expect(result).toBe(review);
      expect(review.deleteOne).toHaveBeenCalledTimes(1);
    });

    it("should propagate database errors when deleting a review", async () => {
      const userId = createId();
      const review = createReviewDocument({
        user: userId,
      });

      const databaseError = new Error("Database delete failed.");

      review.deleteOne.mockRejectedValueOnce(databaseError);

      mocks.findById.mockReturnValueOnce(createQuery(review));

      await expect(deleteReview(review._id, userId)).rejects.toBe(
        databaseError,
      );

      expect(review.deleteOne).toHaveBeenCalledTimes(1);
    });

    it("should reject deletion by another user", async () => {
      const review = createReviewDocument();

      mocks.findById.mockReturnValueOnce(createQuery(review));

      await expectAppError(
        deleteReview(review._id, createId()),
        403,
        "REVIEW_FORBIDDEN"
      );

      expect(review.deleteOne).not.toHaveBeenCalled();
    });

    it("should reject deleting a non-existing review", async () => {
      mocks.findById.mockReturnValueOnce(createQuery(null));

      await expect(
        deleteReview(createId(), createId())
      ).rejects.toMatchObject({
        statusCode: 404,
      });
    });
  });

  // ---------------------------------------------------------------------------
  // updateReviewStatus
  // ---------------------------------------------------------------------------

  describe("updateReviewStatus", () => {
    it.each(["pending", "published", "hidden", "rejected"])(
      "should update review status to %s",
      async (status) => {
        const review = createReviewDocument();

        mocks.findById.mockReturnValueOnce(createQuery(review));

        const result = await updateReviewStatus(review._id, {
          status,
        });

        expect(result.status).toBe(status);
        expect(review.save).toHaveBeenCalledTimes(1);
      }
    );

    it("should propagate database errors when saving a review status", async () => {
      const review = createReviewDocument({
        status: "pending",
      });

      const databaseError = new Error("Database status update failed.");

      review.save.mockRejectedValueOnce(databaseError);

      mocks.findById.mockReturnValueOnce(createQuery(review));

      await expect(
        updateReviewStatus(review._id, {
          status: "published",
        }),
      ).rejects.toBe(databaseError);

      expect(review.save).toHaveBeenCalledTimes(1);
    });

    it("should reject invalid status", async () => {
      await expectAppError(
        updateReviewStatus(createId(), {
          status: "open",
        }),
        400,
        "INVALID_REVIEW_STATUS"
      );

      expect(mocks.findById).not.toHaveBeenCalled();
    });

    it("should reject changing a rejected review", async () => {
      const review = createReviewDocument({
        status: "rejected",
      });

      mocks.findById.mockReturnValueOnce(createQuery(review));

      await expectAppError(
        updateReviewStatus(review._id, {
          status: "published",
        }),
        400,
        "REVIEW_STATUS_FINAL"
      );

      expect(review.save).not.toHaveBeenCalled();
    });

    it("should allow keeping a rejected review rejected", async () => {
      const review = createReviewDocument({
        status: "rejected",
      });

      mocks.findById.mockReturnValueOnce(createQuery(review));

      await updateReviewStatus(review._id, {
        status: "rejected",
      });

      expect(review.save).toHaveBeenCalledTimes(1);
    });

    it("should reject updating a non-existing review", async () => {
      mocks.findById.mockReturnValueOnce(createQuery(null));

      await expect(
        updateReviewStatus(createId(), {
          status: "published",
        })
      ).rejects.toMatchObject({
        statusCode: 404,
      });
    });
  });

  // ---------------------------------------------------------------------------
  // getReviewById
  // ---------------------------------------------------------------------------

  describe("getReviewById", () => {
    it("should retrieve a review by ID", async () => {
      const review = createReviewDocument();

      const query = createQuery(review);
      mocks.findById.mockReturnValueOnce(query);

      const result = await getReviewById(review._id);

      expect(result).toBe(review);
      expect(query.populate).toHaveBeenNthCalledWith(1, "user");
      expect(query.populate).toHaveBeenNthCalledWith(2, "targetId");
    });

    it("should reject when the review does not exist", async () => {
      mocks.findById.mockReturnValueOnce(createQuery(null));

      await expect(
        getReviewById(createId())
      ).rejects.toMatchObject({
        statusCode: 404,
      });
    });

    it("should propagate database errors when retrieving a review", async () => {
      const databaseError = new Error("Database read failed.");

      mocks.findById.mockReturnValueOnce({
        ...createQuery(null),
        then(resolve, reject) {
          return Promise.reject(databaseError).then(resolve, reject);
        },
      });

      await expect(getReviewById(createId())).rejects.toBe(databaseError);
    });
  });

  // ---------------------------------------------------------------------------
  // getMyReviews
  // ---------------------------------------------------------------------------

  describe("getMyReviews", () => {
    it("should retrieve the user's reviews", async () => {
      const userId = createId();
      const reviews = [createReviewDocument()];

      const query = createPaginationResult(reviews);

      mocks.find.mockReturnValueOnce(query);
      mocks.countDocuments.mockResolvedValueOnce(1);

      const result = await getMyReviews(userId);

      expect(result.reviews).toBe(reviews);
      expect(result.pagination).toEqual({
        page: 1,
        limit: 20,
        total: 1,
        pages: 1,
      });

      expect(mocks.find).toHaveBeenCalledWith({
        user: expect.any(mongoose.Types.ObjectId),
      });

      expect(query.populate).toHaveBeenCalledWith("targetId");
      expect(query.sort).toHaveBeenCalledWith({
        createdAt: -1,
        _id: -1,
      });
    });

    it("should filter reviews by status", async () => {
      await getMyReviews(createId(), {
        status: "published",
      });

      expect(mocks.find).toHaveBeenCalledWith(
        expect.objectContaining({
          status: "published",
        })
      );
    });

    it("should reject invalid status filter", async () => {
      await expectAppError(
        getMyReviews(createId(), {
          status: "open",
        }),
        400,
        "INVALID_REVIEW_STATUS"
      );

      expect(mocks.find).not.toHaveBeenCalled();
    });

    it("should support custom pagination", async () => {
      const query = createPaginationResult([]);

      mocks.find.mockReturnValueOnce(query);

      const result = await getMyReviews(createId(), {
        page: 2,
        limit: 10,
      });

      expect(query.skip).toHaveBeenCalledWith(10);
      expect(query.limit).toHaveBeenCalledWith(10);

      expect(result.pagination).toMatchObject({
        page: 2,
        limit: 10,
      });
    });

        it("should reject infinite pagination values", async () => {
          await expectAppError(
            getMyReviews(createId(), {
              page: Infinity,
              limit: Infinity,
            }),
            400,
            "INVALID_PAGINATION",
          );

          expect(mocks.find).not.toHaveBeenCalled();
        });

    it.each([
      [0, 20],
      [-1, 20],
      [1.5, 20],
      [1, 0],
      [1, -1],
      [1, 101],
      ["invalid", 20],
    ])(
      "should reject invalid pagination (%s, %s)",
      async (page, limit) => {
        await expectAppError(
          getMyReviews(createId(), {
            page,
            limit,
          }),
          400,
          "INVALID_PAGINATION"
        );

        expect(mocks.find).not.toHaveBeenCalled();
      }
    );

    it("should return zero pages when there are no reviews", async () => {
      mocks.countDocuments.mockResolvedValueOnce(0);

      const result = await getMyReviews(createId());

      expect(result.pagination.pages).toBe(0);
    });
  });

  // ---------------------------------------------------------------------------
  // getTargetReviews
  // ---------------------------------------------------------------------------

  describe("getTargetReviews", () => {
    it("should retrieve published reviews for a target", async () => {
      const targetId = createId();
      const reviews = [createReviewDocument()];

      const query = createPaginationResult(reviews);

      mocks.find.mockReturnValueOnce(query);
      mocks.countDocuments.mockResolvedValueOnce(1);

      const result = await getTargetReviews(
        "Property",
        targetId
      );

      expect(result.reviews).toBe(reviews);

      expect(mocks.find).toHaveBeenCalledWith({
        targetType: "Property",
        targetId: expect.any(mongoose.Types.ObjectId),
        status: "published",
      });

      expect(query.populate).toHaveBeenCalledWith("user");
      expect(query.sort).toHaveBeenCalledWith({
        createdAt: -1,
        _id: -1,
      });
    });

    it.each(["User", "Property", "Service", "Post"])(
      "should support %s target type",
      async (targetType) => {
        await getTargetReviews(targetType, createId());

        expect(mocks.find).toHaveBeenCalledWith(
          expect.objectContaining({
            targetType,
            status: "published",
          })
        );
      }
    );

    it("should reject invalid target type", async () => {
      await expectAppError(
        getTargetReviews("Comment", createId()),
        400,
        "INVALID_TARGET_TYPE"
      );

      expect(mocks.find).not.toHaveBeenCalled();
    });

    it("should support pagination", async () => {
      const query = createPaginationResult([]);

      mocks.find.mockReturnValueOnce(query);

      await getTargetReviews("Property", createId(), {
        page: 3,
        limit: 5,
      });

      expect(query.skip).toHaveBeenCalledWith(10);
      expect(query.limit).toHaveBeenCalledWith(5);
    });

    it("should return pagination metadata", async () => {
      mocks.countDocuments.mockResolvedValueOnce(45);

      const result = await getTargetReviews(
        "Property",
        createId(),
        {
          page: 2,
          limit: 10,
        }
      );

      expect(result.pagination).toEqual({
        page: 2,
        limit: 10,
        total: 45,
        pages: 5,
      });
    });
  });

  // ---------------------------------------------------------------------------
  // getReviews
  // ---------------------------------------------------------------------------

  describe("getReviews", () => {
    it("should retrieve reviews for moderation", async () => {
      const reviews = [createReviewDocument()];
      const query = createPaginationResult(reviews);

      mocks.find.mockReturnValueOnce(query);
      mocks.countDocuments.mockResolvedValueOnce(1);

      const result = await getReviews();

      expect(result.reviews).toBe(reviews);
      expect(mocks.find).toHaveBeenCalledWith({});
      expect(query.populate).toHaveBeenNthCalledWith(1, "user");
      expect(query.populate).toHaveBeenNthCalledWith(2, "targetId");
    });

    it("should filter by status", async () => {
      await getReviews({
        status: "pending",
      });

      expect(mocks.find).toHaveBeenCalledWith(
        expect.objectContaining({
          status: "pending",
        })
      );
    });

    it("should filter by target type", async () => {
      await getReviews({
        targetType: "Service",
      });

      expect(mocks.find).toHaveBeenCalledWith(
        expect.objectContaining({
          targetType: "Service",
        })
      );
    });

    it("should filter by target ID", async () => {
      await getReviews({
        targetId: createId(),
      });

      expect(mocks.find).toHaveBeenCalledWith(
        expect.objectContaining({
          targetId: expect.any(mongoose.Types.ObjectId),
        })
      );
    });

    it("should filter by user ID", async () => {
      await getReviews({
        userId: createId(),
      });

      expect(mocks.find).toHaveBeenCalledWith(
        expect.objectContaining({
          user: expect.any(mongoose.Types.ObjectId),
        })
      );
    });

    it("should filter by rating", async () => {
      await getReviews({
        rating: 4,
      });

      expect(mocks.find).toHaveBeenCalledWith(
        expect.objectContaining({
          rating: 4,
        })
      );
    });

    it("should support multiple filters together", async () => {
      const targetId = createId();
      const userId = createId();

      await getReviews({
        status: "published",
        targetType: "Property",
        targetId,
        userId,
        rating: 5,
      });

      expect(mocks.find).toHaveBeenCalledWith({
        status: "published",
        targetType: "Property",
        targetId: expect.any(mongoose.Types.ObjectId),
        user: expect.any(mongoose.Types.ObjectId),
        rating: 5,
      });
    });

    it("should reject invalid status filter", async () => {
      await expectAppError(
        getReviews({
          status: "open",
        }),
        400,
        "INVALID_REVIEW_STATUS"
      );

      expect(mocks.find).not.toHaveBeenCalled();
    });

    it("should reject invalid target type filter", async () => {
      await expectAppError(
        getReviews({
          targetType: "Comment",
        }),
        400,
        "INVALID_TARGET_TYPE"
      );

      expect(mocks.find).not.toHaveBeenCalled();
    });

    it("should reject invalid rating filter", async () => {
      await expectAppError(
        getReviews({
          rating: 6,
        }),
        400,
        "INVALID_REVIEW_RATING"
      );

      expect(mocks.find).not.toHaveBeenCalled();
    });

    it("should reject invalid pagination", async () => {
      await expectAppError(
        getReviews({
          page: 0,
        }),
        400,
        "INVALID_PAGINATION"
      );

      expect(mocks.find).not.toHaveBeenCalled();
    });

    it("should return pagination metadata", async () => {
      mocks.countDocuments.mockResolvedValueOnce(25);

      const result = await getReviews({
        page: 2,
        limit: 10,
      });

      expect(result.pagination).toEqual({
        page: 2,
        limit: 10,
        total: 25,
        pages: 3,
      });
    });
  });
});
