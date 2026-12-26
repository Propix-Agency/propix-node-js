import mongoose from "mongoose";
import { describe, it, expect } from "vitest";

import Favorite from "./favorite.model.js";

describe("Favorite Model", () => {
  const createValidFavorite = (overrides = {}) => ({
    user: new mongoose.Types.ObjectId(),
    target_type: "Property",
    target_id: new mongoose.Types.ObjectId(),
    ...overrides,
  });

  describe("Schema Validation", () => {
    it("should create a valid favorite", async () => {
      const favorite = new Favorite(createValidFavorite());

      await expect(favorite.validate()).resolves.toBeUndefined();
    });

    it("should require user", async () => {
      const favorite = new Favorite({
        target_type: "Property",
        target_id: new mongoose.Types.ObjectId(),
      });

      await expect(favorite.validate()).rejects.toMatchObject({
        errors: { user: expect.anything() },
      });
    });

    it("should require target_type", async () => {
      const favorite = new Favorite({
        user: new mongoose.Types.ObjectId(),
        target_id: new mongoose.Types.ObjectId(),
      });

      await expect(favorite.validate()).rejects.toMatchObject({
        errors: { target_type: expect.anything() },
      });
    });

    it("should require target_id", async () => {
      const favorite = new Favorite({
        user: new mongoose.Types.ObjectId(),
        target_type: "Property",
      });

      await expect(favorite.validate()).rejects.toMatchObject({
        errors: { target_id: expect.anything() },
      });
    });

    it("should reject an invalid user ObjectId", async () => {
      const favorite = new Favorite(
        createValidFavorite({ user: "invalid-id" }),
      );

      await expect(favorite.validate()).rejects.toMatchObject({
        errors: { user: expect.anything() },
      });
    });

    it("should reject an invalid target ObjectId", async () => {
      const favorite = new Favorite(
        createValidFavorite({ target_id: "invalid-id" }),
      );

      await expect(favorite.validate()).rejects.toMatchObject({
        errors: { target_id: expect.anything() },
      });
    });

    it.each(["Property", "Service", "Post"])(
      "should accept %s as target_type",
      async (targetType) => {
        const favorite = new Favorite(
          createValidFavorite({ target_type: targetType }),
        );

        await expect(favorite.validate()).resolves.toBeUndefined();
      },
    );

    it("should reject an unsupported target_type", async () => {
      const favorite = new Favorite(
        createValidFavorite({ target_type: "User" }),
      );

      await expect(favorite.validate()).rejects.toMatchObject({
        errors: { target_type: expect.anything() },
      });
    });

    it("should reject unknown fields", () => {
      expect(() => {
        new Favorite(
          createValidFavorite({
            unexpectedField: "not-allowed",
          }),
        );
      }).toThrow();
    });
  });

  describe("Schema Configuration", () => {
    it("should use timestamps", () => {
      expect(Favorite.schema.options.timestamps).toBe(true);
    });

    it("should use strict throw mode", () => {
      expect(Favorite.schema.options.strict).toBe("throw");
    });

    it("should disable versionKey", () => {
      expect(Favorite.schema.options.versionKey).toBe(false);
    });

    it("should use the correct model name", () => {
      expect(Favorite.modelName).toBe("Favorite");
    });

    it("should reference User for user", () => {
      expect(Favorite.schema.path("user").options.ref).toBe("User");
    });

    it("should configure target_id with refPath", () => {
      expect(Favorite.schema.path("target_id").options.refPath).toBe(
        "target_type",
      );
    });

    it("should make relationship fields immutable", () => {
      expect(Favorite.schema.path("user").options.immutable).toBe(true);
      expect(Favorite.schema.path("target_type").options.immutable).toBe(true);
      expect(Favorite.schema.path("target_id").options.immutable).toBe(true);
    });

    it("should require all relationship fields", () => {
      expect(Favorite.schema.path("user").isRequired).toBe(true);
      expect(Favorite.schema.path("target_type").isRequired).toBe(true);
      expect(Favorite.schema.path("target_id").isRequired).toBe(true);
    });
  });

  describe("Indexes", () => {
    const indexes = Favorite.schema.indexes();

    it("should define a unique user-target compound index", () => {
      const index = indexes.find(
        ([fields]) =>
          fields.user === 1 &&
          fields.target_type === 1 &&
          fields.target_id === 1,
      );

      expect(index).toBeDefined();
      expect(index[1]).toMatchObject({
        unique: true,
        name: "unique_user_favorite",
      });
    });

    it("should define a target lookup index", () => {
      const index = indexes.find(
        ([fields]) =>
          fields.target_type === 1 &&
          fields.target_id === 1 &&
          fields.createdAt === -1,
      );

      expect(index).toBeDefined();
      expect(index[1]).toMatchObject({
        name: "favorite_target_lookup",
      });
    });
  });
});
