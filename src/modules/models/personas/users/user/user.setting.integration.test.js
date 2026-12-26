import dns from "node:dns";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import User from "./user.model.js";
import UserSetting from "./user.setting.js";

import {
  connectTestDatabase,
  disconnectTestDatabase,
} from "../../../../../tests/setup/testDatabase.js";

describe("UserSetting Model — Database Integration", () => {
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
    await UserSetting.init();
  });

  afterAll(async () => {
    try {
      if (createdUserIds.length > 0) {
        await UserSetting.deleteMany({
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

  it("should enforce one settings document per user", async () => {
    const user = await createUser("Single Settings User");

    const firstSetting = await UserSetting.create({
      user_id: user._id,
    });

    expect(firstSetting.user_id.toString()).toBe(user._id.toString());

    await expect(
      UserSetting.create({
        user_id: user._id,
        language: "en",
      }),
    ).rejects.toMatchObject({
      code: 11000,
    });
  });

  it("should allow different users to have their own settings", async () => {
    const firstUser = await createUser("First Settings User");
    const secondUser = await createUser("Second Settings User");

    const firstSetting = await UserSetting.create({
      user_id: firstUser._id,
      language: "ar",
    });

    const secondSetting = await UserSetting.create({
      user_id: secondUser._id,
      language: "en",
    });

    expect(firstSetting.user_id.toString()).toBe(firstUser._id.toString());

    expect(secondSetting.user_id.toString()).toBe(secondUser._id.toString());

    expect(firstSetting.language).toBe("ar");
    expect(secondSetting.language).toBe("en");
  });

  it("should create the expected unique user_id index in MongoDB", async () => {
    const indexes = await UserSetting.collection.indexes();

    const userIndex = indexes.find((index) => {
      const fields = Object.keys(index.key);

      return fields.length === 1 && index.key.user_id === 1;
    });

    expect(userIndex).toBeDefined();
    expect(userIndex.unique).toBe(true);
  });
});
