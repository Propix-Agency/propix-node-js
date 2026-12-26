
import mongoose from "mongoose";
import { describe, it, expect } from "vitest";

import Review, {
  REVIEW_TARGET_TYPES,
  REVIEW_STATUSES,
} from "./review.model.js";

const createValidReview = (overrides = {}) =>
  new Review({
    user: new mongoose.Types.ObjectId(),
    targetType: "Property",
    targetId: new mongoose.Types.ObjectId(),
    rating: 5,
    content: "Excellent property.",
    ...overrides,
  });

describe("Review Model", () => {
  describe("Schema Validation", () => {
    it("should create a valid review", async () => {
      const review = createValidReview();

      await expect(review.validate()).resolves.toBeUndefined();
    });

    it("should require user", async () => {
      const review = createValidReview({ user: undefined });

      await expect(review.validate()).rejects.toThrow();
    });

    it("should require targetType", async () => {
      const review = createValidReview({ targetType: undefined });

      await expect(review.validate()).rejects.toThrow();
    });

    it("should require targetId", async () => {
      const review = createValidReview({ targetId: undefined });

      await expect(review.validate()).rejects.toThrow();
    });

    it("should require rating", async () => {
      const review = createValidReview({ rating: undefined });

      await expect(review.validate()).rejects.toThrow();
    });

    it("should reject an invalid user ObjectId", async () => {
      const review = createValidReview({ user: "invalid-id" });

      await expect(review.validate()).rejects.toThrow();
    });

    it("should reject an invalid target ObjectId", async () => {
      const review = createValidReview({ targetId: "invalid-id" });

      await expect(review.validate()).rejects.toThrow();
    });

    it.each(REVIEW_TARGET_TYPES)(
      "should accept %s as targetType",
      async (targetType) => {
        const review = createValidReview({ targetType });

        await expect(review.validate()).resolves.toBeUndefined();
      }
    );

    it("should reject an unsupported targetType", async () => {
      const review = createValidReview({
        targetType: "Conversation",
      });

      await expect(review.validate()).rejects.toThrow();
    });

    it("should accept rating 1", async () => {
      const review = createValidReview({ rating: 1 });

      await expect(review.validate()).resolves.toBeUndefined();
    });

    it("should accept rating 5", async () => {
      const review = createValidReview({ rating: 5 });

      await expect(review.validate()).resolves.toBeUndefined();
    });

    it("should accept rating 3", async () => {
      const review = createValidReview({ rating: 3 });

      await expect(review.validate()).resolves.toBeUndefined();
    });

    it("should reject rating below 1", async () => {
      const review = createValidReview({ rating: 0 });

      await expect(review.validate()).rejects.toThrow();
    });

    it("should reject rating above 5", async () => {
      const review = createValidReview({ rating: 6 });

      await expect(review.validate()).rejects.toThrow();
    });

    it("should reject a decimal rating", async () => {
      const review = createValidReview({ rating: 4.5 });

      await expect(review.validate()).rejects.toThrow(
        "Rating must be an integer between 1 and 5."
      );
    });

    it("should reject a non-numeric rating", async () => {
      const review = createValidReview({ rating: "excellent" });

      await expect(review.validate()).rejects.toThrow();
    });

    it("should allow an empty content", async () => {
      const review = createValidReview({ content: "" });

      await expect(review.validate()).resolves.toBeUndefined();
    });

    it("should allow content to be omitted", async () => {
      const review = createValidReview({ content: undefined });

      await expect(review.validate()).resolves.toBeUndefined();
    });

    it("should trim content", async () => {
      const review = createValidReview({
        content: "  Great experience.  ",
      });

      await review.validate();

      expect(review.content).toBe("Great experience.");
    });

    it("should reject content longer than 2000 characters", async () => {
      const review = createValidReview({
        content: "a".repeat(2001),
      });

      await expect(review.validate()).rejects.toThrow();
    });

    it("should accept content with exactly 2000 characters", async () => {
      const review = createValidReview({
        content: "a".repeat(2000),
      });

      await expect(review.validate()).resolves.toBeUndefined();
    });

    it.each(REVIEW_STATUSES)(
      "should accept %s as status",
      async (status) => {
        const review = createValidReview({ status });

        await expect(review.validate()).resolves.toBeUndefined();
      }
    );

    it("should reject an unsupported status", async () => {
      const review = createValidReview({
        status: "archived",
      });

      await expect(review.validate()).rejects.toThrow();
    });

    it("should reject unknown fields", () => {
      expect(() =>
        createValidReview({
          unknownField: "not allowed",
        })
      ).toThrow(mongoose.Error.StrictModeError);
    });
  });

  describe("Self Review Validation", () => {
    it("should reject a user reviewing themselves", async () => {
      const userId = new mongoose.Types.ObjectId();

      const review = createValidReview({
        user: userId,
        targetType: "User",
        targetId: userId,
      });

      await expect(review.validate()).rejects.toThrow(
        "Users cannot review themselves."
      );
    });

    it("should allow a user to review another user", async () => {
      const review = createValidReview({
        user: new mongoose.Types.ObjectId(),
        targetType: "User",
        targetId: new mongoose.Types.ObjectId(),
      });

      await expect(review.validate()).resolves.toBeUndefined();
    });

    it("should allow a user to review a Property", async () => {
      const review = createValidReview({
        targetType: "Property",
      });

      await expect(review.validate()).resolves.toBeUndefined();
    });
  });

  describe("Default Values", () => {
    it("should default status to pending", () => {
      const review = createValidReview({ status: undefined });

      expect(review.status).toBe("pending");
    });

    it("should default content to an empty string", () => {
      const review = createValidReview({ content: undefined });

      expect(review.content).toBe("");
    });
  });

  describe("Schema Configuration", () => {
    it("should use timestamps", () => {
      expect(Review.schema.options.timestamps).toBe(true);
    });

    it("should use strict throw mode", () => {
      expect(Review.schema.options.strict).toBe("throw");
    });

    it("should disable versionKey", () => {
      expect(Review.schema.options.versionKey).toBe(false);
    });

    it("should use the correct model name", () => {
      expect(Review.modelName).toBe("Review");
    });

    it("should reference User for user", () => {
      expect(Review.schema.path("user").options.ref).toBe("User");
    });

    it("should configure targetId with refPath", () => {
      expect(Review.schema.path("targetId").options.refPath).toBe(
        "targetType"
      );
    });

    it("should make user immutable", () => {
      expect(Review.schema.path("user").options.immutable).toBe(true);
    });

    it("should make targetType and targetId immutable", () => {
      expect(
        Review.schema.path("targetType").options.immutable
      ).toBe(true);

      expect(
        Review.schema.path("targetId").options.immutable
      ).toBe(true);
    });

    it("should require the main review fields", () => {
      expect(Review.schema.path("user").isRequired).toBe(true);
      expect(Review.schema.path("targetType").isRequired).toBe(true);
      expect(Review.schema.path("targetId").isRequired).toBe(true);
      expect(Review.schema.path("rating").isRequired).toBe(true);
      expect(Review.schema.path("status").isRequired).toBe(true);
    });

    it("should configure rating minimum and maximum", () => {
      expect(Review.schema.path("rating").options.min).toBe(1);
      expect(Review.schema.path("rating").options.max).toBe(5);
    });

    it("should configure content maximum length", () => {
      expect(Review.schema.path("content").options.maxlength).toBe(2000);
    });

    it("should use the expected target types", () => {
      expect(Review.schema.path("targetType").enumValues).toEqual(
        REVIEW_TARGET_TYPES
      );
    });

    it("should use the expected statuses", () => {
      expect(Review.schema.path("status").enumValues).toEqual(
        REVIEW_STATUSES
      );
    });
  });

  describe("Indexes", () => {
    const indexes = Review.schema.indexes();

    it("should define a unique user-target review index", () => {
      const index = indexes.find(
        ([fields]) =>
          fields.user === 1 &&
          fields.targetType === 1 &&
          fields.targetId === 1
      );

      expect(index).toBeDefined();
      expect(index[1].unique).toBe(true);
      expect(index[1].name).toBe("unique_user_target_review");
    });

    it("should define a target published reviews index", () => {
      const index = indexes.find(
        ([fields]) =>
          fields.targetType === 1 &&
          fields.targetId === 1 &&
          fields.status === 1 &&
          fields.createdAt === -1
      );

      expect(index).toBeDefined();
      expect(index[1].name).toBe("target_published_reviews");
    });

    it("should define a user review history index", () => {
      const index = indexes.find(
        ([fields]) =>
          fields.user === 1 &&
          fields.createdAt === -1
      );

      expect(index).toBeDefined();
      expect(index[1].name).toBe("user_review_history");
    });

    it("should define exactly three indexes", () => {
      expect(indexes).toHaveLength(3);
    });
  });
});
