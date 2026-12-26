
import mongoose from "mongoose";
import { describe, it, expect } from "vitest";

import Share from "./share.model.js";

const createValidShare = (overrides = {}) =>
  new Share({
    user: new mongoose.Types.ObjectId(),
    target_type: "Property",
    target_id: new mongoose.Types.ObjectId(),
    channel: "native",
    ...overrides,
  });

describe("Share Model", () => {
  describe("Schema Validation", () => {
    it("should create a valid share", async () => {
      const share = createValidShare();

      await expect(share.validate()).resolves.toBeUndefined();
    });

    it("should require user", async () => {
      const share = createValidShare({ user: undefined });

      await expect(share.validate()).rejects.toThrow();
    });

    it("should require target_type", async () => {
      const share = createValidShare({
        target_type: undefined,
      });

      await expect(share.validate()).rejects.toThrow();
    });

    it("should require target_id", async () => {
      const share = createValidShare({
        target_id: undefined,
      });

      await expect(share.validate()).rejects.toThrow();
    });

    it("should require channel", async () => {
      const share = createValidShare({ channel: undefined });

      await expect(share.validate()).rejects.toThrow();
    });

    it("should reject an invalid user ObjectId", async () => {
      const share = createValidShare({
        user: "invalid-id",
      });

      await expect(share.validate()).rejects.toThrow();
    });

    it("should reject an invalid target ObjectId", async () => {
      const share = createValidShare({
        target_id: "invalid-id",
      });

      await expect(share.validate()).rejects.toThrow();
    });

    it.each(["Property", "Service", "Post"])(
      "should accept %s as target_type",
      async (targetType) => {
        const share = createValidShare({
          target_type: targetType,
        });

        await expect(share.validate()).resolves.toBeUndefined();
      },
    );

    it("should reject an unsupported target_type", async () => {
      const share = createValidShare({
        target_type: "User",
      });

      await expect(share.validate()).rejects.toThrow();
    });

    it.each([
      "native",
      "copy_link",
      "whatsapp",
      "facebook",
      "messenger",
      "other",
    ])("should accept %s as channel", async (channel) => {
      const share = createValidShare({ channel });

      await expect(share.validate()).resolves.toBeUndefined();
    });

    it("should reject an unsupported channel", async () => {
      const share = createValidShare({
        channel: "telegram",
      });

      await expect(share.validate()).rejects.toThrow();
    });

    it("should reject unknown fields", () => {
      expect(() => {
        createValidShare({
          unknownField: "not allowed",
        });
      }).toThrow(mongoose.Error.StrictModeError);
    });
  });

  describe("Schema Configuration", () => {
    it("should use timestamps", () => {
      expect(Share.schema.options.timestamps).toBe(true);
    });

    it("should use strict throw mode", () => {
      expect(Share.schema.options.strict).toBe("throw");
    });

    it("should disable versionKey", () => {
      expect(Share.schema.options.versionKey).toBe(false);
    });

    it("should use the correct model name", () => {
      expect(Share.modelName).toBe("Share");
    });

    it("should reference User for user", () => {
      expect(Share.schema.path("user").options.ref).toBe("User");
    });

    it("should configure target_id with refPath", () => {
      expect(Share.schema.path("target_id").options.refPath).toBe(
        "target_type",
      );
    });

    it("should make relationship fields immutable", () => {
      const immutableFields = [
        "user",
        "target_type",
        "target_id",
        "channel",
      ];

      immutableFields.forEach((field) => {
        expect(Share.schema.path(field).options.immutable).toBe(true);
      });
    });

    it("should require all share fields", () => {
      const requiredFields = [
        "user",
        "target_type",
        "target_id",
        "channel",
      ];

      requiredFields.forEach((field) => {
        expect(Share.schema.path(field).isRequired).toBe(true);
      });
    });
  });

  describe("Indexes", () => {
    it("should define a target shares lookup index", () => {
      const indexes = Share.schema.indexes();

      const targetIndex = indexes.find(
        ([keys]) =>
          keys.target_type === 1 &&
          keys.target_id === 1 &&
          keys.createdAt === -1,
      );

      expect(targetIndex).toBeDefined();
      expect(targetIndex[1].name).toBe("share_target_lookup");
    });

    it("should define a user shares lookup index", () => {
      const indexes = Share.schema.indexes();

      const userIndex = indexes.find(
        ([keys]) => keys.user === 1 && keys.createdAt === -1,
      );

      expect(userIndex).toBeDefined();
      expect(userIndex[1].name).toBe("share_user_lookup");
    });

    it("should define a target channel lookup index", () => {
      const indexes = Share.schema.indexes();

      const channelIndex = indexes.find(
        ([keys]) =>
          keys.target_type === 1 &&
          keys.target_id === 1 &&
          keys.channel === 1,
      );

      expect(channelIndex).toBeDefined();
      expect(channelIndex[1].name).toBe("share_channel_lookup");
    });

    it("should not define a unique index", () => {
      const indexes = Share.schema.indexes();

      const uniqueIndexes = indexes.filter(
        ([, options]) => options.unique === true,
      );

      expect(uniqueIndexes).toHaveLength(0);
    });
  });
});
