import mongoose from "mongoose";
import { describe, it, expect } from "vitest";

import Comment from "./comment.model.js";

const createValidComment = (overrides = {}) =>
  new Comment({
    content: "This is a valid comment.",
    author: new mongoose.Types.ObjectId(),
    target_type: "Property",
    target_id: new mongoose.Types.ObjectId(),
    ...overrides,
  });

describe("Comment Model", () => {
  describe("Schema Validation", () => {
    it("should create a valid comment", async () => {
      const comment = createValidComment();

      await expect(comment.validate()).resolves.toBeUndefined();
    });

    it("should require content", async () => {
      const comment = createValidComment({ content: undefined });

      await expect(comment.validate()).rejects.toThrow();
    });

    it("should reject empty content", async () => {
      const comment = createValidComment({ content: "   " });

      await expect(comment.validate()).rejects.toThrow();
    });

    it("should reject content longer than 2000 characters", async () => {
      const comment = createValidComment({
        content: "a".repeat(2001),
      });

      await expect(comment.validate()).rejects.toThrow();
    });

    it("should trim content", async () => {
      const comment = createValidComment({
        content: "  Valid comment  ",
      });

      await comment.validate();

      expect(comment.content).toBe("Valid comment");
    });

    it("should require author", async () => {
      const comment = createValidComment({ author: undefined });

      await expect(comment.validate()).rejects.toThrow();
    });

    it("should require target_type", async () => {
      const comment = createValidComment({
        target_type: undefined,
      });

      await expect(comment.validate()).rejects.toThrow();
    });

    it("should require target_id", async () => {
      const comment = createValidComment({
        target_id: undefined,
      });

      await expect(comment.validate()).rejects.toThrow();
    });

    it("should reject an invalid author ObjectId", async () => {
      const comment = createValidComment({
        author: "invalid-id",
      });

      await expect(comment.validate()).rejects.toThrow();
    });

    it("should reject an invalid target ObjectId", async () => {
      const comment = createValidComment({
        target_id: "invalid-id",
      });

      await expect(comment.validate()).rejects.toThrow();
    });

    it.each(["Property", "Service", "Post"])(
      "should accept %s as target_type",
      async (targetType) => {
        const comment = createValidComment({
          target_type: targetType,
        });

        await expect(comment.validate()).resolves.toBeUndefined();
      },
    );

    it("should reject an unsupported target_type", async () => {
      const comment = createValidComment({
        target_type: "User",
      });

      await expect(comment.validate()).rejects.toThrow();
    });

    it("should allow a comment without a parent comment", async () => {
      const comment = createValidComment();

      await comment.validate();

      expect(comment.parentComment).toBeNull();
    });

    it("should accept a valid parentComment ObjectId", async () => {
      const comment = createValidComment({
        parentComment: new mongoose.Types.ObjectId(),
      });

      await expect(comment.validate()).resolves.toBeUndefined();
    });

    it("should reject an invalid parentComment ObjectId", async () => {
      const comment = createValidComment({
        parentComment: "invalid-id",
      });

      await expect(comment.validate()).rejects.toThrow();
    });

        it("should default isDeleted to false", async () => {
          const comment = createValidComment();

          await comment.validate();

          expect(comment.isDeleted).toBe(false);
        });

        it("should default deletedAt to null", async () => {
          const comment = createValidComment();

          await comment.validate();

          expect(comment.deletedAt).toBeNull();
        });

        it("should accept valid soft deletion metadata", async () => {
          const comment = createValidComment({
            isDeleted: true,
            deletedAt: new Date(),
          });

          await expect(comment.validate()).resolves.toBeUndefined();
        });

        it("should reject a deleted comment without deletedAt", async () => {
          const comment = createValidComment({
            isDeleted: true,
            deletedAt: null,
          });

          await expect(comment.validate()).rejects.toThrow();
        });

        it("should reject a non-deleted comment with deletedAt", async () => {
          const comment = createValidComment({
            isDeleted: false,
            deletedAt: new Date(),
          });

          await expect(comment.validate()).rejects.toThrow();
        });

    it("should prevent a comment from being its own parent", async () => {
      const comment = createValidComment();

      comment.parentComment = comment._id;

      await expect(comment.validate()).rejects.toThrow();
    });

    it("should reject unknown fields", () => {
      expect(() => {
        createValidComment({
          unknownField: "not allowed",
        });
      }).toThrow(mongoose.Error.StrictModeError);
    });
  });

  describe("Schema Configuration", () => {
    it("should use timestamps", () => {
      expect(Comment.schema.options.timestamps).toBe(true);
    });

    it("should use strict throw mode", () => {
      expect(Comment.schema.options.strict).toBe("throw");
    });

    it("should disable versionKey", () => {
      expect(Comment.schema.options.versionKey).toBe(false);
    });

    it("should use the correct model name", () => {
      expect(Comment.modelName).toBe("Comment");
    });

    it("should reference User for author", () => {
      expect(Comment.schema.path("author").options.ref).toBe("User");
    });

    it("should configure target_id with refPath", () => {
      expect(Comment.schema.path("target_id").options.refPath).toBe(
        "target_type",
      );
    });

    it("should reference Comment for parentComment", () => {
      expect(Comment.schema.path("parentComment").options.ref).toBe("Comment");
    });

    it("should make relationship fields immutable", () => {
      const immutableFields = [
        "author",
        "target_type",
        "target_id",
        "parentComment",
      ];

      immutableFields.forEach((field) => {
        expect(Comment.schema.path(field).options.immutable).toBe(true);
      });
    });

    it("should require the main relationship fields", () => {
      const requiredFields = ["content", "author", "target_type", "target_id"];

      requiredFields.forEach((field) => {
        expect(Comment.schema.path(field).isRequired).toBe(true);
      });
    });
  });

  describe("Indexes", () => {
    it("should define a target comments lookup index", () => {
      const indexes = Comment.schema.indexes();

      const targetIndex = indexes.find(
        ([keys]) =>
          keys.target_type === 1 &&
          keys.target_id === 1 &&
          keys.createdAt === -1,
      );

      expect(targetIndex).toBeDefined();
      expect(targetIndex[1].name).toBe("comment_target_lookup");
    });

    it("should define an author comments lookup index", () => {
      const indexes = Comment.schema.indexes();

      const authorIndex = indexes.find(
        ([keys]) => keys.author === 1 && keys.createdAt === -1,
      );

      expect(authorIndex).toBeDefined();
      expect(authorIndex[1].name).toBe("comment_author_lookup");
    });

    it("should define a replies lookup index", () => {
      const indexes = Comment.schema.indexes();

      const repliesIndex = indexes.find(
        ([keys]) => keys.parentComment === 1 && keys.createdAt === 1,
      );

      expect(repliesIndex).toBeDefined();
      expect(repliesIndex[1].name).toBe("comment_replies_lookup");
    });
  });
});
