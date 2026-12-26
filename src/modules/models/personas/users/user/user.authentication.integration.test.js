
import dns from "node:dns";

import mongoose from "mongoose";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import User from "./user.model.js";
import UserAuthentication from "./user.authentication.js";

import {
  connectTestDatabase,
  disconnectTestDatabase,
} from "../../../../../tests/setup/testDatabase.js";

describe("UserAuthentication Model — Database Integration", () => {
  const createdUserIds = [];

  const createUser = async (displayName) => {
    const user = await User.create({
      display_name: displayName,
    });

    createdUserIds.push(user._id);

    return user;
  };

  beforeAll(async () => {
    dns.setServers(["1.1.1.1", "8.8.8.8"]);

    await connectTestDatabase();

    await User.init();
    await UserAuthentication.init();
  });

  afterAll(async () => {
    try {
      if (createdUserIds.length > 0) {
        await UserAuthentication.deleteMany({
          user_id: { $in: createdUserIds },
        });

        await User.deleteMany({
          _id: { $in: createdUserIds },
        });
      }
    } finally {
      await disconnectTestDatabase();
    }
  });

  it("should enforce unique email addresses", async () => {
    const firstUser = await createUser("Email User One");
    const secondUser = await createUser("Email User Two");

    const email = "duplicate@example.com";

    const firstAuthentication = await UserAuthentication.create({
      user_id: firstUser._id,
      email,
    });

    expect(firstAuthentication.email).toBe(email);

    await expect(
      UserAuthentication.create({
        user_id: secondUser._id,
        email,
      }),
    ).rejects.toMatchObject({
      code: 11000,
    });
  });

  it("should enforce unique phone numbers", async () => {
    const firstUser = await createUser("Phone User One");
    const secondUser = await createUser("Phone User Two");

    const phone = "+96170123456";

    const firstAuthentication = await UserAuthentication.create({
      user_id: firstUser._id,
      phone,
    });

    expect(firstAuthentication.phone).toBe(phone);

    await expect(
      UserAuthentication.create({
        user_id: secondUser._id,
        phone,
      }),
    ).rejects.toMatchObject({
      code: 11000,
    });
  });

  it("should enforce unique OAuth provider identities", async () => {
    const firstUser = await createUser("OAuth User One");
    const secondUser = await createUser("OAuth User Two");

    const providerUserId = "google-user-unique-123";

    const firstAuthentication = await UserAuthentication.create({
      user_id: firstUser._id,
      oauth_providers: [
        {
          provider: "google",
          provider_user_id: providerUserId,
        },
      ],
    });

    expect(firstAuthentication.oauth_providers[0].provider).toBe("google");

    await expect(
      UserAuthentication.create({
        user_id: secondUser._id,
        oauth_providers: [
          {
            provider: "google",
            provider_user_id: providerUserId,
          },
        ],
      }),
    ).rejects.toMatchObject({
      code: 11000,
    });
  });

  it("should allow the same provider user ID across different providers", async () => {
    const googleUser = await createUser("Google Provider User");
    const appleUser = await createUser("Apple Provider User");

    const providerUserId = "shared-provider-user-id";

    const googleAuthentication = await UserAuthentication.create({
      user_id: googleUser._id,
      oauth_providers: [
        {
          provider: "google",
          provider_user_id: providerUserId,
        },
      ],
    });

    const appleAuthentication = await UserAuthentication.create({
      user_id: appleUser._id,
      oauth_providers: [
        {
          provider: "apple",
          provider_user_id: providerUserId,
        },
      ],
    });

    expect(googleAuthentication.oauth_providers[0].provider).toBe("google");
    expect(appleAuthentication.oauth_providers[0].provider).toBe("apple");
  });

  it("should enforce one authentication document per user", async () => {
    const user = await createUser("Single Authentication User");

    await UserAuthentication.create({
      user_id: user._id,
      email: "single-auth@example.com",
    });

    await expect(
      UserAuthentication.create({
        user_id: user._id,
        phone: "+96171123456",
      }),
    ).rejects.toMatchObject({
      code: 11000,
    });
  });

  it("should create all expected unique indexes in MongoDB", async () => {
    const indexes = await UserAuthentication.collection.indexes();

    const expectedIndexes = [
      ["user_id"],
      ["email"],
      ["phone"],
      [
        "oauth_providers.provider",
        "oauth_providers.provider_user_id",
      ],
    ];

    for (const expectedFields of expectedIndexes) {
      const index = indexes.find((item) => {
        const actualFields = Object.keys(item.key);

        return (
          actualFields.length === expectedFields.length &&
          expectedFields.every((field) => field in item.key)
        );
      });

      expect(index).toBeDefined();
      expect(index.unique).toBe(true);
    }
  });
});
