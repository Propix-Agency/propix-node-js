import dns from "node:dns";

import mongoose from "mongoose";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import User from "./user.model.js";

import {
  connectTestDatabase,
  disconnectTestDatabase,
} from "../../../../../tests/setup/testDatabase.js";

describe("User Model — Database Integration", () => {
  const createdUserIds = [];

  beforeAll(async () => {
    dns.setServers(["1.1.1.1", "8.8.8.8"]);

    await connectTestDatabase();

    await User.init();
  });

  afterAll(async () => {
    if (createdUserIds.length > 0) {
      await User.deleteMany({
        _id: { $in: createdUserIds },
      });
    }

    await disconnectTestDatabase();
  });

  it("should enforce unique public_id values", async () => {
    const publicId = "550e8400-e29b-41d4-a716-446655440000";

    const firstUser = await User.create({
      display_name: "Integration User One",
      public_id: publicId,
    });

    createdUserIds.push(firstUser._id);

    expect(firstUser.public_id).toBe(publicId);

    await expect(
      User.create({
        display_name: "Integration User Two",
        public_id: publicId,
      }),
    ).rejects.toMatchObject({
      code: 11000,
    });
  });

  it("should allow users with different public_id values", async () => {
    const firstPublicId = "550e8400-e29b-41d4-a716-446655440001";

    const secondPublicId = "550e8400-e29b-41d4-a716-446655440002";

    const firstUser = await User.create({
      display_name: "Integration User Three",
      public_id: firstPublicId,
    });

    createdUserIds.push(firstUser._id);

    const secondUser = await User.create({
      display_name: "Integration User Four",
      public_id: secondPublicId,
    });

    createdUserIds.push(secondUser._id);

    expect(firstUser.public_id).toBe(firstPublicId);
    expect(secondUser.public_id).toBe(secondPublicId);

    expect(firstUser.public_id).not.toBe(secondUser.public_id);
  });

  it("should create users with automatically generated public_id values", async () => {
    const user = await User.create({
      display_name: "Integration Generated User",
    });

    createdUserIds.push(user._id);

    expect(user.public_id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
  });

  it("should prevent changing public_id after a user has been saved", async () => {
    const user = await User.create({
      display_name: "Immutable Public ID User",
    });

    createdUserIds.push(user._id);

    const originalPublicId = user.public_id;

    user.public_id = "550e8400-e29b-41d4-a716-446655440099";

    try {
      await user.save();
    } catch (error) {
      expect(error.message).toMatch(/public_id.*immutable/i);
    }

    const persistedUser = await User.findById(user._id);

    expect(persistedUser).not.toBeNull();
    expect(persistedUser.public_id).toBe(originalPublicId);
  });

  it("should create the unique public_id index in MongoDB", async () => {
    const indexes = await User.collection.indexes();

    const publicIdIndex = indexes.find(
      (index) => index.name === "user_public_id_unique",
    );

    expect(publicIdIndex).toBeDefined();
    expect(publicIdIndex.key).toEqual({ public_id: 1 });
    expect(publicIdIndex.unique).toBe(true);
  });
});
