
import mongoose from "mongoose";
import { describe, it, expect } from "vitest";

import OwnerSetting, {
  OWNER_PROFILE_VISIBILITY,
  OWNER_CONTACT_VISIBILITY,
} from "./owner.setting.js";

describe("OwnerSetting Model", () => {
  const validOwnerSetting = {
    owner_profile_id: new mongoose.Types.ObjectId(),
  };

  it("should create a valid owner setting", async () => {
    const setting = new OwnerSetting(validOwnerSetting);

    await expect(setting.validate()).resolves.toBeUndefined();
  });

  it("should require owner_profile_id", async () => {
    const setting = new OwnerSetting({});

    await expect(setting.validate()).rejects.toThrow();
  });

  it("should use the default profile visibility", () => {
    const setting = new OwnerSetting(validOwnerSetting);

    expect(setting.profile_visibility).toBe("public");
  });

  it("should accept all supported profile visibility values", async () => {
    for (const visibility of OWNER_PROFILE_VISIBILITY) {
      const setting = new OwnerSetting({
        ...validOwnerSetting,
        profile_visibility: visibility,
      });

      await expect(setting.validate()).resolves.toBeUndefined();
    }
  });

  it("should reject an unsupported profile visibility", async () => {
    const setting = new OwnerSetting({
      ...validOwnerSetting,
      profile_visibility: "private",
    });

    await expect(setting.validate()).rejects.toThrow();
  });

  it("should use the default contact visibility", () => {
    const setting = new OwnerSetting(validOwnerSetting);

    expect(setting.contact_visibility).toBe("public");
  });

  it("should accept all supported contact visibility values", async () => {
    for (const visibility of OWNER_CONTACT_VISIBILITY) {
      const setting = new OwnerSetting({
        ...validOwnerSetting,
        contact_visibility: visibility,
      });

      await expect(setting.validate()).resolves.toBeUndefined();
    }
  });

  it("should reject an unsupported contact visibility", async () => {
    const setting = new OwnerSetting({
      ...validOwnerSetting,
      contact_visibility: "private",
    });

    await expect(setting.validate()).rejects.toThrow();
  });

  it("should allow customizing both visibility settings", () => {
    const setting = new OwnerSetting({
      ...validOwnerSetting,
      profile_visibility: "followers_only",
      contact_visibility: "none",
    });

    expect(setting.profile_visibility).toBe("followers_only");
    expect(setting.contact_visibility).toBe("none");
  });

  it("should allow all visibility settings to be none", async () => {
    const setting = new OwnerSetting({
      ...validOwnerSetting,
      profile_visibility: "none",
      contact_visibility: "none",
    });

    await expect(setting.validate()).resolves.toBeUndefined();
  });

  it("should allow messages by default", () => {
    const setting = new OwnerSetting(validOwnerSetting);

    expect(setting.allow_messages).toBe(true);
  });

  it("should allow disabling messages", async () => {
    const setting = new OwnerSetting({
      ...validOwnerSetting,
      allow_messages: false,
    });

    await expect(setting.validate()).resolves.toBeUndefined();
    expect(setting.allow_messages).toBe(false);
  });

  it("should reject a non-boolean allow_messages value", async () => {
    const setting = new OwnerSetting({
      ...validOwnerSetting,
      allow_messages: "enabled",
    });

    await expect(setting.validate()).rejects.toThrow();
  });

  it("should reject unknown root-level fields", () => {
    expect(
      () =>
        new OwnerSetting({
          ...validOwnerSetting,
          followers: [],
        }),
    ).toThrow(mongoose.Error.StrictModeError);
  });

  it("should use the OwnerProfile model reference", () => {
    expect(
      OwnerSetting.schema.path("owner_profile_id").options.ref,
    ).toBe("OwnerProfile");
  });

  it("should make owner_profile_id required and immutable", () => {
    const ownerProfileIdPath =
      OwnerSetting.schema.path("owner_profile_id");

    expect(ownerProfileIdPath.isRequired).toBe(true);
    expect(ownerProfileIdPath.options.immutable).toBe(true);
  });

  it("should define timestamps", () => {
    expect(OwnerSetting.schema.options.timestamps).toBe(true);
  });

  it("should not define the default version key", () => {
    expect(OwnerSetting.schema.options.versionKey).toBe(false);
  });

  it("should define strict throw mode", () => {
    expect(OwnerSetting.schema.options.strict).toBe("throw");
  });

  it("should define a unique owner_profile_id index", () => {
    const indexes = OwnerSetting.schema.indexes();

    expect(indexes).toContainEqual([
      { owner_profile_id: 1 },
      { unique: true },
    ]);
  });

  it("should expose the supported visibility values", () => {
    expect(OWNER_PROFILE_VISIBILITY).toEqual([
      "public",
      "followers_only",
      "none",
    ]);

    expect(OWNER_CONTACT_VISIBILITY).toEqual([
      "public",
      "followers_only",
      "none",
    ]);
  });

  it("should register the model as OwnerSetting", () => {
    expect(OwnerSetting.modelName).toBe("OwnerSetting");
  });
});
