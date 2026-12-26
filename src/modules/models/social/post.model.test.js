import mongoose from "mongoose";
import { describe, it, expect } from "vitest";

import Post, { POST_VISIBILITIES } from "./post.model.js";

describe("Post Model", () => {
  const userId = new mongoose.Types.ObjectId();

  it("should create a valid post", async () => {
    const post = new Post({
      user_id: userId,
      content: "This is a social post.",
    });

    await expect(post.validate()).resolves.toBeUndefined();

    expect(post.user_id.toString()).toBe(userId.toString());
    expect(post.visibility).toBe("public");
    expect(post.media).toEqual([]);
  });

  it("should allow an image-only post", async () => {
    const post = new Post({
      user_id: userId,
      media: [{ url: "uploads/image.jpg" }],
    });

    await expect(post.validate()).resolves.toBeUndefined();
  });

  it("should reject a post without content or media", async () => {
    const post = new Post({
      user_id: userId,
    });

    await expect(post.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });
  });

  it("should require user_id", async () => {
    const post = new Post({
      content: "Post without owner",
    });

    await expect(post.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });
  });

  it("should reject invalid visibility", async () => {
    const post = new Post({
      user_id: userId,
      content: "Test post",
      visibility: "everyone",
    });

    await expect(post.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });
  });

  it("should support all allowed visibility values", async () => {
    for (const visibility of POST_VISIBILITIES) {
      const post = new Post({
        user_id: userId,
        content: "Test post",
        visibility,
      });

      await expect(post.validate()).resolves.toBeUndefined();
    }
  });

  it("should reject media without a URL", async () => {
    const post = new Post({
      user_id: userId,
      media: [{ alt_text: "Missing URL" }],
    });

    await expect(post.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });
  });

  it("should reject content exceeding maximum length", async () => {
    const post = new Post({
      user_id: userId,
      content: "a".repeat(3001),
    });

    await expect(post.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });
  });

  it("should reject unknown root fields", () => {
    expect(
      () =>
        new Post({
          user_id: userId,
          content: "Test post",
          unknown_field: true,
        }),
    ).toThrow(mongoose.Error.StrictModeError);
  });

  it("should not contain a portfolio_id field", () => {
    expect(Post.schema.path("portfolio_id")).toBeUndefined();
  });

  it("should not contain a portfolio reference", () => {
    const paths = Object.keys(Post.schema.paths);

    expect(
      paths.some(
        (path) =>
          Post.schema.path(path)?.options?.ref === "ServiceProviderPortfolio",
      ),
    ).toBe(false);
  });

  it("should enable timestamps", () => {
    expect(Post.schema.options.timestamps).toBe(true);
  });

  it("should make user_id immutable", () => {
    expect(Post.schema.path("user_id").options.immutable).toBe(true);
  });

  it("should define the user posts index", () => {
    const indexes = Post.schema.indexes();

    expect(
      indexes.some(
        ([fields]) => fields.user_id === 1 && fields.createdAt === -1,
      ),
    ).toBe(true);
  });

  it("should define the visibility feed index", () => {
    const indexes = Post.schema.indexes();

    expect(
      indexes.some(
        ([fields]) => fields.visibility === 1 && fields.createdAt === -1,
      ),
    ).toBe(true);
  });

  it("should not define a portfolio index", () => {
    const indexes = Post.schema.indexes();

    expect(
      indexes.some(([fields]) => Object.hasOwn(fields, "portfolio_id")),
    ).toBe(false);
  });
});
