import mongoose from "mongoose";
import { describe, expect, it } from "vitest";

import Service from "../../models/personas/users/serviceProvider/service/service.model.js";
import User from "../../models/personas/users/user/user.model.js";
import Property from "../../models/property/property.model.js";
import Post from "../../models/social/post.model.js";

import Comment from "../../models/social/comment.model.js";
import Review from "../../models/social/review.model.js";

import {
  SOCIAL_TARGET_MODELS,
  assertDifferentUsers,
  getSocialTargetModel,
  normalizeObjectId,
} from "./social.helpers.js";

describe("Social Helpers", () => {
  describe("normalizeObjectId", () => {
    it("should accept a valid ObjectId", () => {
      const id = new mongoose.Types.ObjectId();

      expect(normalizeObjectId(id)).toBe(id);
    });

    it("should convert a valid hexadecimal string to ObjectId", () => {
      const id = new mongoose.Types.ObjectId();

      const result = normalizeObjectId(id.toString());

      expect(result).toBeInstanceOf(mongoose.Types.ObjectId);
      expect(result.toString()).toBe(id.toString());
    });

    it("should accept a document containing an ObjectId", () => {
      const id = new mongoose.Types.ObjectId();

      const result = normalizeObjectId({ _id: id });

      expect(result).toBe(id);
    });

    it("should reject an invalid ObjectId string", () => {
      expect(() => normalizeObjectId("invalid-id")).toThrow(
        expect.objectContaining({
          statusCode: 400,
          code: "INVALID_REFERENCE",
        }),
      );
    });

    it("should reject a missing ObjectId", () => {
      expect(() => normalizeObjectId(null)).toThrow(
        expect.objectContaining({
          statusCode: 400,
          code: "INVALID_REFERENCE",
        }),
      );
    });

    it("should include the field name in the error message", () => {
      expect(() => normalizeObjectId("invalid-id", "targetId")).toThrow(
        "targetId must be a valid MongoDB ObjectId.",
      );
    });
  });

  describe("getSocialTargetModel", () => {
    it("should resolve the User model", () => {
      expect(getSocialTargetModel("User")).toBe(User);
    });

    it("should resolve the Property model", () => {
      expect(getSocialTargetModel("Property")).toBe(Property);
    });

    it("should resolve the Service model", () => {
      expect(getSocialTargetModel("Service")).toBe(Service);
    });

    it("should resolve the Post model", () => {
      expect(getSocialTargetModel("Post")).toBe(Post);
    });

    it("should resolve the Comment model", () => {
      expect(getSocialTargetModel("Comment")).toBe(Comment);
    });

    it("should resolve the Review model", () => {
      expect(getSocialTargetModel("Review")).toBe(Review);
    });

    it("should expose exactly the six supported target models", () => {
      expect(SOCIAL_TARGET_MODELS).toEqual({
        User,
        Property,
        Service,
        Post,
        Comment,
        Review,
      });

      expect(Object.keys(SOCIAL_TARGET_MODELS)).toHaveLength(6);
    });

    it("should reject an unsupported target type", () => {
      expect(() => getSocialTargetModel("Unknown")).toThrow(
        expect.objectContaining({
          statusCode: 400,
          code: "INVALID_TARGET_TYPE",
        }),
      );
    });

    it("should reject a missing target type", () => {
      expect(() => getSocialTargetModel(undefined)).toThrow(
        expect.objectContaining({
          statusCode: 400,
          code: "INVALID_TARGET_TYPE",
        }),
      );
    });
  });

  describe("assertDifferentUsers", () => {
    it("should accept two different users", () => {
      const firstId = new mongoose.Types.ObjectId();
      const secondId = new mongoose.Types.ObjectId();

      const result = assertDifferentUsers(firstId, secondId);

      expect(result.firstId.toString()).toBe(firstId.toString());
      expect(result.secondId.toString()).toBe(secondId.toString());
    });

    it("should reject the same user", () => {
      const userId = new mongoose.Types.ObjectId();

      expect(() => assertDifferentUsers(userId, userId)).toThrow(
        expect.objectContaining({
          statusCode: 400,
          code: "SELF_INTERACTION_NOT_ALLOWED",
        }),
      );
    });

    it("should reject invalid user IDs", () => {
      expect(() =>
        assertDifferentUsers("invalid-id", new mongoose.Types.ObjectId()),
      ).toThrow(
        expect.objectContaining({
          statusCode: 400,
          code: "INVALID_REFERENCE",
        }),
      );
    });
  });
});
