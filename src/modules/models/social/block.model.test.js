
import mongoose from "mongoose";
import { describe, it, expect } from "vitest";

import Block from "./block.model.js";

describe("Block Model", () => {
  const createValidBlock = (overrides = {}) => ({
    blocker: new mongoose.Types.ObjectId(),
    blocked: new mongoose.Types.ObjectId(),
    ...overrides,
  });

  describe("Schema Validation", () => {
    it("should create a valid block relationship", async () => {
      const block = new Block(createValidBlock());

      await expect(block.validate()).resolves.toBeUndefined();
    });

    it("should require blocker", async () => {
      const block = new Block({
        blocked: new mongoose.Types.ObjectId(),
      });

      await expect(block.validate()).rejects.toMatchObject({
        errors: {
          blocker: expect.anything(),
        },
      });
    });

    it("should require blocked", async () => {
      const block = new Block({
        blocker: new mongoose.Types.ObjectId(),
      });

      await expect(block.validate()).rejects.toMatchObject({
        errors: {
          blocked: expect.anything(),
        },
      });
    });

    it("should reject invalid blocker ObjectId", async () => {
      const block = new Block(
        createValidBlock({ blocker: "invalid-id" })
      );

      await expect(block.validate()).rejects.toMatchObject({
        errors: {
          blocker: expect.anything(),
        },
      });
    });

    it("should reject invalid blocked ObjectId", async () => {
      const block = new Block(
        createValidBlock({ blocked: "invalid-id" })
      );

      await expect(block.validate()).rejects.toMatchObject({
        errors: {
          blocked: expect.anything(),
        },
      });
    });

    it("should prevent a user from blocking themselves", async () => {
      const userId = new mongoose.Types.ObjectId();

      const block = new Block({
        blocker: userId,
        blocked: userId,
      });

      await expect(block.validate()).rejects.toMatchObject({
        errors: {
          blocked: expect.anything(),
        },
      });
    });

    it("should reject unknown fields", () => {
      expect(() => {
        new Block(
          createValidBlock({
            unexpectedField: "not-allowed",
          })
        );
      }).toThrow();
    });
  });

  describe("Schema Configuration", () => {
    it("should use timestamps", () => {
      expect(Block.schema.options.timestamps).toBe(true);
    });

    it("should use strict throw mode", () => {
      expect(Block.schema.options.strict).toBe("throw");
    });

    it("should disable versionKey", () => {
      expect(Block.schema.options.versionKey).toBe(false);
    });

    it("should use the correct Mongoose model name", () => {
      expect(Block.modelName).toBe("Block");
    });

    it("should reference User for blocker and blocked", () => {
      expect(Block.schema.path("blocker").options.ref).toBe("User");
      expect(Block.schema.path("blocked").options.ref).toBe("User");
    });

    it("should make blocker and blocked immutable", () => {
      expect(Block.schema.path("blocker").options.immutable).toBe(true);
      expect(Block.schema.path("blocked").options.immutable).toBe(true);
    });

    it("should require both relationship fields", () => {
      expect(Block.schema.path("blocker").isRequired).toBe(true);
      expect(Block.schema.path("blocked").isRequired).toBe(true);
    });
  });

  describe("Indexes", () => {
    const indexes = Block.schema.indexes();

    it("should define a unique blocker-blocked compound index", () => {
      const index = indexes.find(
        ([fields]) =>
          fields.blocker === 1 &&
          fields.blocked === 1
      );

      expect(index).toBeDefined();
      expect(index[1]).toMatchObject({
        unique: true,
        name: "unique_block_relationship",
      });
    });

    it("should define a reverse lookup index for blocked users", () => {
      const index = indexes.find(
        ([fields]) =>
          fields.blocked === 1 &&
          fields.createdAt === -1
      );

      expect(index).toBeDefined();
      expect(index[1]).toMatchObject({
        name: "blocked_user_lookup",
      });
    });
  });
});
