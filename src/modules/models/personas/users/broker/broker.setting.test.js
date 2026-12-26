
import mongoose from "mongoose";
import { describe, it, expect } from "vitest";

import BrokerSetting, {
  BROKER_PROFILE_VISIBILITY,
  BROKER_CONTACT_VISIBILITY,
} from "./broker.setting.js";

describe("BrokerSetting Model", () => {
  const validBrokerSetting = {
    broker_profile_id: new mongoose.Types.ObjectId(),
  };

  it("should create a valid broker setting", async () => {
    const setting = new BrokerSetting(validBrokerSetting);

    await expect(setting.validate()).resolves.toBeUndefined();
  });

  it("should require broker_profile_id", async () => {
    const setting = new BrokerSetting({});

    await expect(setting.validate()).rejects.toThrow();
  });

  it("should use the default profile visibility", () => {
    const setting = new BrokerSetting(validBrokerSetting);

    expect(setting.profile_visibility).toBe("public");
  });

  it("should accept all supported profile visibility values", async () => {
    for (const visibility of BROKER_PROFILE_VISIBILITY) {
      const setting = new BrokerSetting({
        ...validBrokerSetting,
        profile_visibility: visibility,
      });

      await expect(setting.validate()).resolves.toBeUndefined();
    }
  });

  it("should reject an unsupported profile visibility", async () => {
    const setting = new BrokerSetting({
      ...validBrokerSetting,
      profile_visibility: "private",
    });

    await expect(setting.validate()).rejects.toThrow();
  });

  it("should use the default contact visibility", () => {
    const setting = new BrokerSetting(validBrokerSetting);

    expect(setting.contact_visibility).toBe("public");
  });

  it("should accept all supported contact visibility values", async () => {
    for (const visibility of BROKER_CONTACT_VISIBILITY) {
      const setting = new BrokerSetting({
        ...validBrokerSetting,
        contact_visibility: visibility,
      });

      await expect(setting.validate()).resolves.toBeUndefined();
    }
  });

  it("should reject an unsupported contact visibility", async () => {
    const setting = new BrokerSetting({
      ...validBrokerSetting,
      contact_visibility: "private",
    });

    await expect(setting.validate()).rejects.toThrow();
  });

  it("should allow customizing both visibility settings", () => {
    const setting = new BrokerSetting({
      ...validBrokerSetting,
      profile_visibility: "followers_only",
      contact_visibility: "none",
    });

    expect(setting.profile_visibility).toBe("followers_only");
    expect(setting.contact_visibility).toBe("none");
  });

  it("should allow all visibility settings to be none", async () => {
    const setting = new BrokerSetting({
      ...validBrokerSetting,
      profile_visibility: "none",
      contact_visibility: "none",
    });

    await expect(setting.validate()).resolves.toBeUndefined();
  });

  it("should allow messages by default", () => {
    const setting = new BrokerSetting(validBrokerSetting);

    expect(setting.allow_messages).toBe(true);
  });

  it("should allow disabling messages", async () => {
    const setting = new BrokerSetting({
      ...validBrokerSetting,
      allow_messages: false,
    });

    await expect(setting.validate()).resolves.toBeUndefined();
    expect(setting.allow_messages).toBe(false);
  });

  it("should reject a non-boolean allow_messages value", async () => {
    const setting = new BrokerSetting({
      ...validBrokerSetting,
      allow_messages: "enabled",
    });

    await expect(setting.validate()).rejects.toThrow();
  });

  it("should show service areas by default", () => {
    const setting = new BrokerSetting(validBrokerSetting);

    expect(setting.show_service_areas).toBe(true);
  });

  it("should allow hiding service areas", async () => {
    const setting = new BrokerSetting({
      ...validBrokerSetting,
      show_service_areas: false,
    });

    await expect(setting.validate()).resolves.toBeUndefined();
    expect(setting.show_service_areas).toBe(false);
  });

  it("should reject a non-boolean show_service_areas value", async () => {
    const setting = new BrokerSetting({
      ...validBrokerSetting,
      show_service_areas: "enabled",
    });

    await expect(setting.validate()).rejects.toThrow();
  });

  it("should hide the license number by default", () => {
    const setting = new BrokerSetting(validBrokerSetting);

    expect(setting.show_license_number).toBe(false);
  });

  it("should allow showing the license number", async () => {
    const setting = new BrokerSetting({
      ...validBrokerSetting,
      show_license_number: true,
    });

    await expect(setting.validate()).resolves.toBeUndefined();
    expect(setting.show_license_number).toBe(true);
  });

  it("should reject a non-boolean show_license_number value", async () => {
    const setting = new BrokerSetting({
      ...validBrokerSetting,
      show_license_number: "enabled",
    });

    await expect(setting.validate()).rejects.toThrow();
  });

  it("should allow customizing all settings together", async () => {
    const setting = new BrokerSetting({
      ...validBrokerSetting,
      profile_visibility: "followers_only",
      contact_visibility: "none",
      allow_messages: false,
      show_service_areas: false,
      show_license_number: true,
    });

    await expect(setting.validate()).resolves.toBeUndefined();

    expect(setting.profile_visibility).toBe("followers_only");
    expect(setting.contact_visibility).toBe("none");
    expect(setting.allow_messages).toBe(false);
    expect(setting.show_service_areas).toBe(false);
    expect(setting.show_license_number).toBe(true);
  });

  it("should reject unknown root-level fields", () => {
    expect(
      () =>
        new BrokerSetting({
          ...validBrokerSetting,
          followers: [],
        }),
    ).toThrow(mongoose.Error.StrictModeError);
  });

  it("should use the BrokerProfile model reference", () => {
    expect(
      BrokerSetting.schema.path("broker_profile_id").options.ref,
    ).toBe("BrokerProfile");
  });

  it("should make broker_profile_id required and immutable", () => {
    const brokerProfileIdPath =
      BrokerSetting.schema.path("broker_profile_id");

    expect(brokerProfileIdPath.isRequired).toBe(true);
    expect(brokerProfileIdPath.options.immutable).toBe(true);
  });

  it("should define timestamps", () => {
    expect(BrokerSetting.schema.options.timestamps).toBe(true);
  });

  it("should not define the default version key", () => {
    expect(BrokerSetting.schema.options.versionKey).toBe(false);
  });

  it("should define strict throw mode", () => {
    expect(BrokerSetting.schema.options.strict).toBe("throw");
  });

  it("should define a unique broker_profile_id index", () => {
    const indexes = BrokerSetting.schema.indexes();

    expect(indexes).toContainEqual([
      { broker_profile_id: 1 },
      { unique: true },
    ]);
  });

  it("should expose the supported visibility values", () => {
    expect(BROKER_PROFILE_VISIBILITY).toEqual([
      "public",
      "followers_only",
      "none",
    ]);

    expect(BROKER_CONTACT_VISIBILITY).toEqual([
      "public",
      "followers_only",
      "none",
    ]);
  });

  it("should register the model as BrokerSetting", () => {
    expect(BrokerSetting.modelName).toBe("BrokerSetting");
  });
});


/*
ملاحظة حول سلوك الإعدادات
هذه الحقول تخزن تفضيلات الوسيط، لكن تطبيقها الفعلي يجب أن يكون في طبقة الخدمات والاستعلامات:
- profile_visibility = none: لا يظهر الملف في الظهور العام.
- contact_visibility = followers_only: معلومات التواصل تظهر للمتابعين فقط.
- allow_messages = false: لا تُنشأ محادثات جديدة مع الوسيط.
- show_service_areas = false: لا تُعرض نطاقات عمله في الملف العام.
- show_license_number = false: لا يظهر رقم الترخيص للزوار.
*/
