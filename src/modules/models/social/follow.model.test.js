import mongoose from "mongoose";
import { describe, expect, it } from "vitest";

import Follow from "./follow.model.js";

describe("Follow Model", () => {
  const createValidFollow = (overrides = {}) => ({
    follower: new mongoose.Types.ObjectId(),
    following: new mongoose.Types.ObjectId(),
    ...overrides,
  });

  describe("Schema Validation", () => {
    it("should create a valid follow relationship", async () => {
      const follow = new Follow(createValidFollow());

      await expect(follow.validate()).resolves.toBeUndefined();
    });

    it("should require follower", async () => {
      const follow = new Follow({
        following: new mongoose.Types.ObjectId(),
      });

      await expect(follow.validate()).rejects.toMatchObject({
        errors: {
          follower: expect.anything(),
        },
      });
    });

    it("should require following", async () => {
      const follow = new Follow({
        follower: new mongoose.Types.ObjectId(),
      });

      await expect(follow.validate()).rejects.toMatchObject({
        errors: {
          following: expect.anything(),
        },
      });
    });

    it("should reject invalid follower ObjectId", async () => {
      const follow = new Follow(createValidFollow({ follower: "invalid-id" }));

      await expect(follow.validate()).rejects.toMatchObject({
        errors: {
          follower: expect.anything(),
        },
      });
    });

    it("should reject invalid following ObjectId", async () => {
      const follow = new Follow(createValidFollow({ following: "invalid-id" }));

      await expect(follow.validate()).rejects.toMatchObject({
        errors: {
          following: expect.anything(),
        },
      });
    });

    it("should prevent a user from following themselves", async () => {
      const userId = new mongoose.Types.ObjectId();

      const follow = new Follow({
        follower: userId,
        following: userId,
      });

      await expect(follow.validate()).rejects.toMatchObject({
        errors: {
          following: expect.anything(),
        },
      });
    });

    it("should reject unknown fields", () => {
      expect(() => {
        new Follow(
          createValidFollow({
            unexpectedField: "not-allowed",
          }),
        );
      }).toThrow();
    });
  });

  describe("Schema Configuration", () => {
    it("should use timestamps", () => {
      expect(Follow.schema.options.timestamps).toBe(true);
    });

    it("should use strict throw mode", () => {
      expect(Follow.schema.options.strict).toBe("throw");
    });

    it("should disable versionKey", () => {
      expect(Follow.schema.options.versionKey).toBe(false);
    });

    it("should use the correct Mongoose model name", () => {
      expect(Follow.modelName).toBe("Follow");
    });

    it("should reference User for follower and following", () => {
      expect(Follow.schema.path("follower").options.ref).toBe("User");
      expect(Follow.schema.path("following").options.ref).toBe("User");
    });

    it("should make follower and following immutable", () => {
      expect(Follow.schema.path("follower").options.immutable).toBe(true);
      expect(Follow.schema.path("following").options.immutable).toBe(true);
    });

    it("should require both relationship fields", () => {
      expect(Follow.schema.path("follower").isRequired).toBe(true);
      expect(Follow.schema.path("following").isRequired).toBe(true);
    });
  });

  describe("Indexes", () => {
    const indexes = Follow.schema.indexes();

    it("should define a unique follower-following compound index", () => {
      const index = indexes.find(
        ([fields]) => fields.follower === 1 && fields.following === 1,
      );

      expect(index).toBeDefined();
      expect(index[1]).toMatchObject({
        unique: true,
        name: "unique_follow_relationship",
      });
    });

    it("should define a reverse lookup index for following users", () => {
      const index = indexes.find(
        ([fields]) => fields.following === 1 && fields.createdAt === -1,
      );

      expect(index).toBeDefined();
      expect(index[1]).toMatchObject({
        name: "following_user_lookup",
      });
    });

    it("should define a lookup index for users followed by a specific user", () => {
      const index = indexes.find(
        ([fields]) => fields.follower === 1 && fields.createdAt === -1,
      );

      expect(index).toBeDefined();
      expect(index[1]).toMatchObject({
        name: "follower_user_lookup",
      });
    });
  });
});
