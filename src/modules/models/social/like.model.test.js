
import mongoose from "mongoose";
import { describe, it, expect } from "vitest";

import Like from "./like.model.js";

describe("Like Model", () => {
  const createValidLike = (overrides = {}) => ({
    user: new mongoose.Types.ObjectId(),
    target_type: "Property",
    target_id: new mongoose.Types.ObjectId(),
    ...overrides,
  });

  describe("Schema Validation", () => {
    it("should create a valid like", async () => {
      const like = new Like(createValidLike());

      await expect(like.validate()).resolves.toBeUndefined();
    });

    it("should require user", async () => {
      const like = new Like({
        target_type: "Property",
        target_id: new mongoose.Types.ObjectId(),
      });

      await expect(like.validate()).rejects.toMatchObject({
        errors: { user: expect.anything() },
      });
    });

    it("should require target_type", async () => {
      const like = new Like({
        user: new mongoose.Types.ObjectId(),
        target_id: new mongoose.Types.ObjectId(),
      });

      await expect(like.validate()).rejects.toMatchObject({
        errors: { target_type: expect.anything() },
      });
    });

    it("should require target_id", async () => {
      const like = new Like({
        user: new mongoose.Types.ObjectId(),
        target_type: "Property",
      });

      await expect(like.validate()).rejects.toMatchObject({
        errors: { target_id: expect.anything() },
      });
    });

    it("should reject an invalid user ObjectId", async () => {
      const like = new Like(
        createValidLike({ user: "invalid-id" })
      );

      await expect(like.validate()).rejects.toMatchObject({
        errors: { user: expect.anything() },
      });
    });

    it("should reject an invalid target ObjectId", async () => {
      const like = new Like(
        createValidLike({ target_id: "invalid-id" })
      );

      await expect(like.validate()).rejects.toMatchObject({
        errors: { target_id: expect.anything() },
      });
    });

    it.each(["Property", "Service", "Post"])(
      "should accept %s as target_type",
      async (targetType) => {
        const like = new Like(
          createValidLike({ target_type: targetType })
        );

        await expect(like.validate()).resolves.toBeUndefined();
      }
    );

    it("should reject an unsupported target_type", async () => {
      const like = new Like(
        createValidLike({ target_type: "User" })
      );

      await expect(like.validate()).rejects.toMatchObject({
        errors: { target_type: expect.anything() },
      });
    });

    it("should reject unknown fields", () => {
      expect(() => {
        new Like(
          createValidLike({
            unexpectedField: "not-allowed",
          })
        );
      }).toThrow();
    });
  });

  describe("Schema Configuration", () => {
    it("should use timestamps", () => {
      expect(Like.schema.options.timestamps).toBe(true);
    });

    it("should use strict throw mode", () => {
      expect(Like.schema.options.strict).toBe("throw");
    });

    it("should disable versionKey", () => {
      expect(Like.schema.options.versionKey).toBe(false);
    });

    it("should use the correct model name", () => {
      expect(Like.modelName).toBe("Like");
    });

    it("should reference User for user", () => {
      expect(Like.schema.path("user").options.ref).toBe("User");
    });

    it("should configure target_id with refPath", () => {
      expect(Like.schema.path("target_id").options.refPath)
        .toBe("target_type");
    });

    it("should make relationship fields immutable", () => {
      expect(Like.schema.path("user").options.immutable).toBe(true);
      expect(Like.schema.path("target_type").options.immutable).toBe(true);
      expect(Like.schema.path("target_id").options.immutable).toBe(true);
    });

    it("should require all relationship fields", () => {
      expect(Like.schema.path("user").isRequired).toBe(true);
      expect(Like.schema.path("target_type").isRequired).toBe(true);
      expect(Like.schema.path("target_id").isRequired).toBe(true);
    });
  });

  describe("Indexes", () => {
    const indexes = Like.schema.indexes();

    it("should define a unique user-target compound index", () => {
      const index = indexes.find(
        ([fields]) =>
          fields.user === 1 &&
          fields.target_type === 1 &&
          fields.target_id === 1
      );

      expect(index).toBeDefined();
      expect(index[1]).toMatchObject({
        unique: true,
        name: "unique_user_like",
      });
    });

    it("should define a target lookup index", () => {
      const index = indexes.find(
        ([fields]) =>
          fields.target_type === 1 &&
          fields.target_id === 1 &&
          fields.createdAt === -1
      );

      expect(index).toBeDefined();
      expect(index[1]).toMatchObject({
        name: "like_target_lookup",
      });
    });
  });
});
