
import {
  describe,
  it,
  expect,
} from "vitest";

import mongoose from "mongoose";

import UserSetting, {
  USER_LANGUAGES,
  USER_THEMES,
} from "./user.setting.js";

const validUserSetting = {
  user_id: new mongoose.Types.ObjectId(),
};

describe("UserSetting Model", () => {
  it("should create a valid settings document", async () => {
    const setting = new UserSetting(validUserSetting);

    await expect(setting.validate()).resolves.toBeUndefined();
  });

  it("should require user_id", async () => {
    const setting = new UserSetting({});

    await expect(setting.validate()).rejects.toThrow(
      mongoose.Error.ValidationError
    );
  });

  it("should accept all supported languages", async () => {
    for (const language of USER_LANGUAGES) {
      const setting = new UserSetting({
        ...validUserSetting,
        language,
      });

      await expect(setting.validate()).resolves.toBeUndefined();
    }
  });

  it("should reject an unsupported language", async () => {
    const setting = new UserSetting({
      ...validUserSetting,
      language: "fr",
    });

    await expect(setting.validate()).rejects.toThrow(
      mongoose.Error.ValidationError
    );
  });

it("should use English as the default language", () => {
  const setting = new UserSetting(validUserSetting);

  expect(setting.language).toBe("en");
});

  it("should accept all supported themes", async () => {
    for (const theme of USER_THEMES) {
      const setting = new UserSetting({
        ...validUserSetting,
        theme,
      });

      await expect(setting.validate()).resolves.toBeUndefined();
    }
  });

  it("should reject an unsupported theme", async () => {
    const setting = new UserSetting({
      ...validUserSetting,
      theme: "blue",
    });

    await expect(setting.validate()).rejects.toThrow(
      mongoose.Error.ValidationError
    );
  });

  it("should use system as the default theme", () => {
    const setting = new UserSetting(validUserSetting);

    expect(setting.theme).toBe("system");
  });

it("should define default notification preferences", () => {
  const setting = new UserSetting(validUserSetting);

  expect(setting.notifications.enabled).toBe(true);

  expect(setting.notifications.channels.toObject()).toEqual({
    push: true,
    email: false,
    sms: false,
  });

  expect(setting.notifications.types.toObject()).toEqual({
    messages: true,
    property_updates: true,
    service_updates: true,
    account_updates: true,
    promotions: false,
    social_updates: true,
    system_updates: true,
  });
});

  it("should allow disabling all notifications", async () => {
    const setting = new UserSetting({
      ...validUserSetting,
      notifications: {
        enabled: false,
      },
    });

    await expect(setting.validate()).resolves.toBeUndefined();

    expect(setting.notifications.enabled).toBe(false);
  });

  it("should allow customizing notification channels", async () => {
    const setting = new UserSetting({
      ...validUserSetting,
      notifications: {
        channels: {
          push: false,
          email: true,
          sms: true,
        },
      },
    });

    await expect(setting.validate()).resolves.toBeUndefined();

    expect(setting.notifications.channels.push).toBe(false);
    expect(setting.notifications.channels.email).toBe(true);
    expect(setting.notifications.channels.sms).toBe(true);
  });

  it("should allow customizing notification types", async () => {
    const setting = new UserSetting({
      ...validUserSetting,
      notifications: {
        types: {
          messages: false,
          promotions: true,
        },
      },
    });

    await expect(setting.validate()).resolves.toBeUndefined();

    expect(setting.notifications.types.messages).toBe(false);
    expect(setting.notifications.types.promotions).toBe(true);
  });

  it("should allow customizing social and system notification types", async () => {
    const setting = new UserSetting({
      ...validUserSetting,
      notifications: {
        types: {
          social_updates: false,
          system_updates: false,
        },
      },
    });

    await expect(setting.validate()).resolves.toBeUndefined();

    expect(setting.notifications.types.social_updates).toBe(false);
    expect(setting.notifications.types.system_updates).toBe(false);
  });

  it("should reject a non-boolean notification channel", async () => {
    const setting = new UserSetting({
      ...validUserSetting,
      notifications: {
        channels: {
          push: "enabled",
        },
      },
    });

    await expect(setting.validate()).rejects.toThrow(
      mongoose.Error.ValidationError
    );
  });

  it("should reject a non-boolean notification type", async () => {
    const setting = new UserSetting({
      ...validUserSetting,
      notifications: {
        types: {
          messages: "enabled",
        },
      },
    });

    await expect(setting.validate()).rejects.toThrow(
      mongoose.Error.ValidationError
    );
  });

  it("should define default privacy preferences", () => {
    const setting = new UserSetting(validUserSetting);

    expect(setting.privacy.toObject()).toEqual({
      show_online_status: true,
      show_last_active: true,
    });
  });

  it("should allow customizing privacy preferences", async () => {
    const setting = new UserSetting({
      ...validUserSetting,
      privacy: {
        show_online_status: false,
        show_last_active: false,
      },
    });

    await expect(setting.validate()).resolves.toBeUndefined();

    expect(setting.privacy.show_online_status).toBe(false);
    expect(setting.privacy.show_last_active).toBe(false);
  });

  it("should reject a non-boolean privacy preference", async () => {
    const setting = new UserSetting({
      ...validUserSetting,
      privacy: {
        show_online_status: "hidden",
      },
    });

    await expect(setting.validate()).rejects.toThrow(
      mongoose.Error.ValidationError
    );
  });

  it("should reject unknown root-level fields", () => {
    expect(() => {
      new UserSetting({
        ...validUserSetting,
        password: "secret123",
      });
    }).toThrow(mongoose.Error.StrictModeError);
  });


it("should not persist unknown notification channel fields", () => {
  const setting = new UserSetting({
    ...validUserSetting,
    notifications: {
      channels: {
        push: true,
        whatsapp: true,
      },
    },
  });

  expect(setting.notifications.channels.toObject()).not.toHaveProperty(
    "whatsapp",
  );
});

it("should not persist unknown notification type fields", () => {
  const setting = new UserSetting({
    ...validUserSetting,
    notifications: {
      types: {
        messages: true,
        unknown_type: true,
      },
    },
  });

  expect(setting.notifications.types.toObject()).not.toHaveProperty(
    "unknown_type",
  );
});

it("should not persist unknown privacy fields", () => {
  const setting = new UserSetting({
    ...validUserSetting,
    privacy: {
      show_online_status: true,
      show_phone_number: true,
    },
  });

  expect(setting.privacy.toObject()).not.toHaveProperty("show_phone_number");
});


  it("should use the User model reference", () => {
    expect(
      UserSetting.schema.path("user_id").options.ref
    ).toBe("User");
  });

  it("should make user_id immutable", () => {
    expect(
      UserSetting.schema.path("user_id").options.immutable
    ).toBe(true);
  });

  it("should define timestamps", () => {
    expect(
      UserSetting.schema.options.timestamps
    ).toBe(true);
  });

  it("should not define the default version key", () => {
    expect(
      UserSetting.schema.options.versionKey
    ).toBe(false);
  });

  it("should define the unique user_id index", () => {
    const indexes = UserSetting.schema.indexes();

    const userIndex = indexes.find(
      ([fields]) =>
        Object.keys(fields).length === 1 &&
        fields.user_id === 1
    );

    expect(userIndex).toBeDefined();
    expect(userIndex[1].unique).toBe(true);
  });

  it("should expose the supported languages and themes", () => {
    expect(USER_LANGUAGES).toEqual(["ar", "en"]);

    expect(USER_THEMES).toEqual([
      "system",
      "light",
      "dark",
    ]);
  });
});
