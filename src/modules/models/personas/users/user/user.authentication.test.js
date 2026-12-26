import mongoose from "mongoose";

import { describe, it, expect } from "vitest";

import UserAuthentication, {
  OAUTH_PROVIDERS,
} from "./user.authentication.js";

const validUserAuthentication = {
  user_id: new mongoose.Types.ObjectId(),
  email: "TEST@EXAMPLE.COM",
  phone: "+96170123456",
  password_hash: "$argon2id$v=19$m=65536,t=3,p=4$test-hash-value",
};

describe("UserAuthentication Model", () => {
  it("should create a valid authentication document", async () => {
    const authentication = new UserAuthentication(validUserAuthentication);

    await expect(authentication.validate()).resolves.toBeUndefined();
  });

  it("should normalize email to lowercase and trim whitespace", () => {
    const authentication = new UserAuthentication({
      ...validUserAuthentication,
      email: "  TEST@EXAMPLE.COM  ",
    });

    expect(authentication.email).toBe("test@example.com");
  });

  it("should reject an invalid email", async () => {
    const authentication = new UserAuthentication({
      ...validUserAuthentication,
      email: "invalid-email",
    });

    await expect(authentication.validate()).rejects.toThrow(
      mongoose.Error.ValidationError,
    );
  });

  it("should reject email longer than 254 characters", async () => {
    const authentication = new UserAuthentication({
      ...validUserAuthentication,
      email: `${"a".repeat(245)}@example.com`,
    });

    await expect(authentication.validate()).rejects.toThrow(
      mongoose.Error.ValidationError,
    );
  });

  it("should accept an international phone number", async () => {
    const authentication = new UserAuthentication({
      user_id: new mongoose.Types.ObjectId(),
      phone: "+96170123456",
    });

    await expect(authentication.validate()).resolves.toBeUndefined();
  });

  it("should reject an invalid phone number", async () => {
    const authentication = new UserAuthentication({
      user_id: new mongoose.Types.ObjectId(),
      phone: "70123456",
    });

    await expect(authentication.validate()).rejects.toThrow(
      mongoose.Error.ValidationError,
    );
  });

  it("should reject a phone number longer than 16 characters", async () => {
    const authentication = new UserAuthentication({
      user_id: new mongoose.Types.ObjectId(),
      phone: `+${"1".repeat(16)}`,
    });

    await expect(authentication.validate()).rejects.toThrow(
      mongoose.Error.ValidationError,
    );
  });

  it("should accept email-only authentication", async () => {
    const authentication = new UserAuthentication({
      user_id: new mongoose.Types.ObjectId(),
      email: "user@example.com",
    });

    await expect(authentication.validate()).resolves.toBeUndefined();
  });

  it("should accept phone-only authentication", async () => {
    const authentication = new UserAuthentication({
      user_id: new mongoose.Types.ObjectId(),
      phone: "+96170123456",
    });

    await expect(authentication.validate()).resolves.toBeUndefined();
  });

  it("should reject authentication without any login method", async () => {
    const authentication = new UserAuthentication({
      user_id: new mongoose.Types.ObjectId(),
    });

    await expect(authentication.validate()).rejects.toThrow(
      mongoose.Error.ValidationError,
    );
  });

  it("should accept Google OAuth authentication", async () => {
    const authentication = new UserAuthentication({
      user_id: new mongoose.Types.ObjectId(),
      oauth_providers: [
        {
          provider: "google",
          provider_user_id: "google-user-123",
        },
      ],
    });

    await expect(authentication.validate()).resolves.toBeUndefined();
  });

  it("should accept Apple OAuth authentication", async () => {
    const authentication = new UserAuthentication({
      user_id: new mongoose.Types.ObjectId(),
      oauth_providers: [
        {
          provider: "apple",
          provider_user_id: "apple-user-123",
        },
      ],
    });

    await expect(authentication.validate()).resolves.toBeUndefined();
  });

  it("should accept multiple OAuth providers", async () => {
    const authentication = new UserAuthentication({
      user_id: new mongoose.Types.ObjectId(),
      oauth_providers: [
        {
          provider: "google",
          provider_user_id: "google-user-123",
        },
        {
          provider: "apple",
          provider_user_id: "apple-user-123",
        },
      ],
    });

    await expect(authentication.validate()).resolves.toBeUndefined();
  });

  it("should reject an unsupported OAuth provider", async () => {
    const authentication = new UserAuthentication({
      user_id: new mongoose.Types.ObjectId(),
      oauth_providers: [
        {
          provider: "facebook",
          provider_user_id: "facebook-user-123",
        },
      ],
    });

    await expect(authentication.validate()).rejects.toThrow(
      mongoose.Error.ValidationError,
    );
  });

  it("should reject duplicate OAuth providers", async () => {
    const authentication = new UserAuthentication({
      user_id: new mongoose.Types.ObjectId(),
      oauth_providers: [
        {
          provider: "google",
          provider_user_id: "google-user-123",
        },
        {
          provider: "google",
          provider_user_id: "google-user-456",
        },
      ],
    });

    await expect(authentication.validate()).rejects.toThrow(
      mongoose.Error.ValidationError,
    );
  });

  it("should reject OAuth provider without provider_user_id", async () => {
    const authentication = new UserAuthentication({
      user_id: new mongoose.Types.ObjectId(),
      oauth_providers: [
        {
          provider: "google",
        },
      ],
    });

    await expect(authentication.validate()).rejects.toThrow(
      mongoose.Error.ValidationError,
    );
  });

  it("should require email or phone when password_hash is provided", async () => {
    const authentication = new UserAuthentication({
      user_id: new mongoose.Types.ObjectId(),
      password_hash: validUserAuthentication.password_hash,
    });

    await expect(authentication.validate()).rejects.toThrow(
      mongoose.Error.ValidationError,
    );
  });

  it("should reject password hash shorter than 20 characters", async () => {
    const authentication = new UserAuthentication({
      ...validUserAuthentication,
      password_hash: "short",
    });

    await expect(authentication.validate()).rejects.toThrow(
      mongoose.Error.ValidationError,
    );
  });

  it("should reject negative failed_login_attempts", async () => {
    const authentication = new UserAuthentication({
      ...validUserAuthentication,
      failed_login_attempts: -1,
    });

    await expect(authentication.validate()).rejects.toThrow(
      mongoose.Error.ValidationError,
    );
  });

  it("should reject non-integer failed_login_attempts", async () => {
    const authentication = new UserAuthentication({
      ...validUserAuthentication,
      failed_login_attempts: 1.5,
    });

    await expect(authentication.validate()).rejects.toThrow(
      mongoose.Error.ValidationError,
    );
  });

  it("should define timestamps", () => {
    expect(UserAuthentication.schema.options.timestamps).toBe(true);
  });

  it("should not define the default version key", () => {
    expect(UserAuthentication.schema.options.versionKey).toBe(false);
  });

  it("should hide password_hash from query results by default", () => {
    expect(UserAuthentication.schema.path("password_hash").options.select).toBe(
      false,
    );
  });

  it("should use the User model reference", () => {
    expect(UserAuthentication.schema.path("user_id").options.ref).toBe("User");
  });

  it("should require user_id", async () => {
    const authentication = new UserAuthentication({
      email: "user@example.com",
    });

    await expect(authentication.validate()).rejects.toThrow(
      mongoose.Error.ValidationError,
    );
  });

  it("should reject unknown fields", () => {
    expect(() => {
      new UserAuthentication({
        ...validUserAuthentication,
        password: "plain-text-password",
      });
    }).toThrow(mongoose.Error.StrictModeError);
  });

  it("should define the expected unique indexes", () => {
    const indexes = UserAuthentication.schema.indexes();

    const expectedIndexes = [
      ["user_id"],
      ["email"],
      ["phone"],
      ["oauth_providers.provider", "oauth_providers.provider_user_id"],
    ];

    for (const expectedFields of expectedIndexes) {
      const exists = indexes.some(([fields, options]) => {
        const actualFields = Object.keys(fields);

        return (
          actualFields.length === expectedFields.length &&
          expectedFields.every((field) => field in fields) &&
          options.unique === true
        );
      });

      expect(exists).toBe(true);
    }
  });

  it("should expose the supported OAuth providers", () => {
    expect(OAUTH_PROVIDERS).toEqual(["google", "apple"]);
  });
});

/*
الاختبارات تغطي إنشاء السجل، والتحقق من البريد والهاتف، وطرق OAuth، وقواعد كلمة المرور، والحماية من الحقول غير المعروفة، والفهارس.

ملاحظة: هذه اختبارات Schema وValidation؛ لا تختبر فعلياً تفرد البريد والهاتف ومعرّفات OAuth في MongoDB، لأن ذلك يحتاج إلى Integration Tests تتصل بقاعدة بيانات.

ملاحظة هندسية: اختباراتنا الحالية تتحقق من قواعد Mongoose، لكنها لا تختبر بعد تفرد البريد والهاتف فعلياً على مستوى MongoDB أو عمليات المصادقة باستخدام Argon2 وOAuth. سنخصص لذلك اختبارات تكامل عندما نبني خدمات المصادقة.

*/
