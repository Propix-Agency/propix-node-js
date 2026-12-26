
import mongoose from "mongoose";
import { describe, it, expect } from "vitest";

import ServiceProviderSetting, {
  SERVICE_PROVIDER_PROFILE_VISIBILITY,
  SERVICE_PROVIDER_CONTACT_VISIBILITY,
} from "./serviceProvider.setting.js";

describe("ServiceProviderSetting Model", () => {
  const validSetting = {
    service_provider_profile_id: new mongoose.Types.ObjectId(),
  };

  it("should create a valid service provider setting", async () => {
    const setting = new ServiceProviderSetting(validSetting);

    await expect(setting.validate()).resolves.toBeUndefined();
  });

  it("should require service_provider_profile_id", async () => {
    const setting = new ServiceProviderSetting({});

    await expect(setting.validate()).rejects.toThrow();
  });

  it("should use the ServiceProviderProfile model reference", () => {
    expect(
      ServiceProviderSetting.schema.path(
        "service_provider_profile_id",
      ).options.ref,
    ).toBe("ServiceProviderProfile");
  });

  it("should make service_provider_profile_id required and immutable", () => {
    const profileIdPath = ServiceProviderSetting.schema.path(
      "service_provider_profile_id",
    );

    expect(profileIdPath.isRequired).toBe(true);
    expect(profileIdPath.options.immutable).toBe(true);
  });

  it("should use public as the default profile visibility", () => {
    const setting = new ServiceProviderSetting(validSetting);

    expect(setting.profile_visibility).toBe("public");
  });

  it("should accept all supported profile visibility values", async () => {
    for (const visibility of SERVICE_PROVIDER_PROFILE_VISIBILITY) {
      const setting = new ServiceProviderSetting({
        ...validSetting,
        profile_visibility: visibility,
      });

      await expect(setting.validate()).resolves.toBeUndefined();
    }
  });

  it("should reject an unsupported profile visibility", async () => {
    const setting = new ServiceProviderSetting({
      ...validSetting,
      profile_visibility: "private",
    });

    await expect(setting.validate()).rejects.toThrow();
  });

  it("should use public as the default contact visibility", () => {
    const setting = new ServiceProviderSetting(validSetting);

    expect(setting.contact_visibility).toBe("public");
  });

  it("should accept all supported contact visibility values", async () => {
    for (const visibility of SERVICE_PROVIDER_CONTACT_VISIBILITY) {
      const setting = new ServiceProviderSetting({
        ...validSetting,
        contact_visibility: visibility,
      });

      await expect(setting.validate()).resolves.toBeUndefined();
    }
  });

  it("should reject an unsupported contact visibility", async () => {
    const setting = new ServiceProviderSetting({
      ...validSetting,
      contact_visibility: "private",
    });

    await expect(setting.validate()).rejects.toThrow();
  });

  it("should allow customizing both visibility settings", () => {
    const setting = new ServiceProviderSetting({
      ...validSetting,
      profile_visibility: "followers_only",
      contact_visibility: "none",
    });

    expect(setting.profile_visibility).toBe("followers_only");
    expect(setting.contact_visibility).toBe("none");
  });

  it("should allow messages by default", () => {
    const setting = new ServiceProviderSetting(validSetting);

    expect(setting.allow_messages).toBe(true);
  });

  it("should allow disabling messages", async () => {
    const setting = new ServiceProviderSetting({
      ...validSetting,
      allow_messages: false,
    });

    await expect(setting.validate()).resolves.toBeUndefined();
    expect(setting.allow_messages).toBe(false);
  });

  it("should reject a non-boolean allow_messages value", async () => {
    const setting = new ServiceProviderSetting({
      ...validSetting,
      allow_messages: "enabled",
    });

    await expect(setting.validate()).rejects.toThrow();
  });

  it("should show services by default", () => {
    const setting = new ServiceProviderSetting(validSetting);

    expect(setting.show_services).toBe(true);
  });

  it("should allow hiding services", async () => {
    const setting = new ServiceProviderSetting({
      ...validSetting,
      show_services: false,
    });

    await expect(setting.validate()).resolves.toBeUndefined();
    expect(setting.show_services).toBe(false);
  });

  it("should reject a non-boolean show_services value", async () => {
    const setting = new ServiceProviderSetting({
      ...validSetting,
      show_services: "enabled",
    });

    await expect(setting.validate()).rejects.toThrow();
  });

  it("should allow customizing all settings together", async () => {
    const setting = new ServiceProviderSetting({
      ...validSetting,
      profile_visibility: "followers_only",
      contact_visibility: "none",
      allow_messages: false,
      show_services: false,
    });

    await expect(setting.validate()).resolves.toBeUndefined();

    expect(setting.profile_visibility).toBe("followers_only");
    expect(setting.contact_visibility).toBe("none");
    expect(setting.allow_messages).toBe(false);
    expect(setting.show_services).toBe(false);
  });

  it("should reject unknown root-level fields", () => {
    expect(
      () =>
        new ServiceProviderSetting({
          ...validSetting,
          followers: [],
        }),
    ).toThrow(mongoose.Error.StrictModeError);
  });

  it("should define timestamps", () => {
    expect(ServiceProviderSetting.schema.options.timestamps).toBe(true);
  });

  it("should not define the default version key", () => {
    expect(ServiceProviderSetting.schema.options.versionKey).toBe(false);
  });

  it("should define strict throw mode", () => {
    expect(ServiceProviderSetting.schema.options.strict).toBe("throw");
  });

  it("should define a unique service_provider_profile_id index", () => {
    const indexes = ServiceProviderSetting.schema.indexes();

    expect(indexes).toContainEqual([
      { service_provider_profile_id: 1 },
      { unique: true },
    ]);
  });

  it("should expose the supported profile visibility values", () => {
    expect(SERVICE_PROVIDER_PROFILE_VISIBILITY).toEqual([
      "public",
      "followers_only",
      "none",
    ]);
  });

  it("should expose the supported contact visibility values", () => {
    expect(SERVICE_PROVIDER_CONTACT_VISIBILITY).toEqual([
      "public",
      "followers_only",
      "none",
    ]);
  });

  it("should register the model as ServiceProviderSetting", () => {
    expect(ServiceProviderSetting.modelName).toBe(
      "ServiceProviderSetting",
    );
  });
});


/*
show_services يتحكم فقط في إظهار قائمة خدمات مقدم الخدمة ضمن ملفه العام، ولا يعني تعطيل الخدمات نفسها أو حذفها.

كذلك allow_messages يمنع بدء محادثات جديدة، أما المحادثات الموجودة فتبقى خاضعة لقواعد نظام المحادثات الذي صممناه سابقاً.
*/
