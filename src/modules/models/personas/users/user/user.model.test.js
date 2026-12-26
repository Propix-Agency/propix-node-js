import { describe, it, expect } from "vitest";

import mongoose from "mongoose";

import User, { USER_ACCOUNT_STATUSES } from "./user.model.js";

describe("User Model", () => {
  const validUser = {
    display_name: "Abed Slayman",
  };

  it("should create a valid user", async () => {
    const user = new User(validUser);

    await expect(user.validate()).resolves.toBeUndefined();

    expect(user.public_id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );

    expect(user.display_name).toBe("Abed Slayman");
    expect(user.account_status).toBe("active");
    expect(user.avatar).toBeNull();
    expect(user.bio).toBeNull();
    expect(user.address).toBeNull();
    expect(user.last_active_at).toBeNull();
    expect(user.deleted_at).toBeNull();
  });

  it("should generate a unique public_id for each user", () => {
    const firstUser = new User(validUser);
    const secondUser = new User(validUser);

    expect(firstUser.public_id).not.toBe(secondUser.public_id);
  });

  it("should reject an invalid public_id", async () => {
    const user = new User({
      ...validUser,
      public_id: "invalid-uuid",
    });

    await expect(user.validate()).rejects.toThrow();
  });

  it("should accept a valid UUID v4 public_id", async () => {
    const publicId = "550e8400-e29b-41d4-a716-446655440000";

    const user = new User({
      ...validUser,
      public_id: publicId,
    });

    await user.validate();

    expect(user.public_id).toBe(publicId);
  });

  it("should define public_id as required", () => {
    expect(User.schema.path("public_id").isRequired).toBe(true);
  });

  it("should define public_id as immutable", () => {
    expect(User.schema.path("public_id").options.immutable).toBe(true);
  });

  it("should define the unique public_id index", () => {
    const indexes = User.schema.indexes();

    expect(indexes).toContainEqual([
      { public_id: 1 },
      {
        unique: true,
        name: "user_public_id_unique",
      },
    ]);
  });

  it("should trim display_name", async () => {
    const user = new User({
      display_name: "  Abed Slayman  ",
    });

    await user.validate();

    expect(user.display_name).toBe("Abed Slayman");
  });

  it("should reject missing display_name", async () => {
    const user = new User({});

    await expect(user.validate()).rejects.toThrow();
  });

  it("should reject display_name shorter than 2 characters", async () => {
    const user = new User({
      display_name: "A",
    });

    await expect(user.validate()).rejects.toThrow();
  });

  it("should reject display_name longer than 80 characters", async () => {
    const user = new User({
      display_name: "A".repeat(81),
    });

    await expect(user.validate()).rejects.toThrow();
  });

  it("should accept all supported account statuses", async () => {
    for (const status of USER_ACCOUNT_STATUSES) {
      const user = new User({
        ...validUser,
        account_status: status,
      });

      await expect(user.validate()).resolves.toBeUndefined();
    }
  });

  it("should reject an unsupported account status", async () => {
    const user = new User({
      ...validUser,
      account_status: "banned",
    });

    await expect(user.validate()).rejects.toThrow();
  });

  it("should reject an invalid address ObjectId", async () => {
    const user = new User({
      ...validUser,
      address: "invalid-id",
    });

    await expect(user.validate()).rejects.toThrow();
  });

  it("should accept a valid address ObjectId", async () => {
    const addressId = new mongoose.Types.ObjectId();

    const user = new User({
      ...validUser,
      address: addressId,
    });

    await user.validate();

    expect(user.address).toEqual(addressId);
  });

  it("should reject bio longer than 500 characters", async () => {
    const user = new User({
      ...validUser,
      bio: "A".repeat(501),
    });

    await expect(user.validate()).rejects.toThrow();
  });

  it("should reject avatar longer than 500 characters", async () => {
    const user = new User({
      ...validUser,
      avatar: "A".repeat(501),
    });

    await expect(user.validate()).rejects.toThrow();
  });

  it("should reject unknown fields", () => {
    expect(() => {
      new User({
        ...validUser,
        password: "secret123",
      });
    }).toThrow(mongoose.Error.StrictModeError);
  });

  it("should define timestamps", () => {
    expect(User.schema.options.timestamps).toBe(true);
  });

  it("should not define the default version key", () => {
    expect(User.schema.options.versionKey).toBe(false);
  });

  it("should define the expected indexes", () => {
    const indexes = User.schema.indexes();

    expect(indexes).toContainEqual([
      {
        account_status: 1,
        deleted_at: 1,
      },
      {},
    ]);

    expect(indexes).toContainEqual([
      {
        deleted_at: 1,
        createdAt: -1,
      },
      {},
    ]);
  });

  it("should use the Address model reference", () => {
    expect(User.schema.path("address").options.ref).toBe("Address");
  });
});

/*
ما الذي غطيناه؟
ملفات النموذج والاختبار جاهزة
الاختبار	النتيجة المتوقعة
إنشاء مستخدم صحيح	نجاح
الاسم المفقود أو غير الصحيح	رفض
حالات الحساب	قبول القيم المعتمدة فقط
العنوان	قبول ObjectId صحيح
طول النبذة والصورة	التحقق من الحدود
الحقول غير المعرفة	رفض
Timestamps وIndexes	التحقق من إعدادات Schema

ملاحظة: هذه اختبارات Schema محلية ولا تحتاج إلى اتصال MongoDB. لم أشغّلها على بيئتك، لذا شغّل:
npx vitest run src/modules/models/user/user.model.test.js
*/
