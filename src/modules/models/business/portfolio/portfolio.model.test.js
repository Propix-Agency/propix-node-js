import mongoose from "mongoose";
import { describe, it, expect } from "vitest";

import Portfolio, { PORTFOLIO_PROFILE_TYPES } from "./portfolio.model.js";

describe("Portfolio Model", () => {
  const profileId = new mongoose.Types.ObjectId();

  it("should create a valid owner portfolio", async () => {
    const portfolio = new Portfolio({
      profile_type: "OwnerProfile",
      profile_id: profileId,
    });

    await expect(portfolio.validate()).resolves.toBeUndefined();

    expect(portfolio.profile_type).toBe("OwnerProfile");
    expect(portfolio.profile_id.toString()).toBe(profileId.toString());

    expect(portfolio.cover_image).toBeNull();
    expect(portfolio.avatar_image).toBeNull();
    expect(portfolio.description).toBeNull();
  });

  it("should create a valid broker portfolio", async () => {
    const portfolio = new Portfolio({
      profile_type: "BrokerProfile",
      profile_id: profileId,
    });

    await expect(portfolio.validate()).resolves.toBeUndefined();
  });

  it("should create a valid service provider portfolio", async () => {
    const portfolio = new Portfolio({
      profile_type: "ServiceProviderProfile",
      profile_id: profileId,
    });

    await expect(portfolio.validate()).resolves.toBeUndefined();
  });

  it("should create a portfolio with all fields", async () => {
    const portfolio = new Portfolio({
      profile_type: "ServiceProviderProfile",
      profile_id: profileId,
      cover_image: "uploads/portfolio-cover.jpg",
      avatar_image: "uploads/portfolio-avatar.jpg",
      description: "Professional maintenance and repair services.",
    });

    await expect(portfolio.validate()).resolves.toBeUndefined();
  });

  it("should require profile_type", async () => {
    const portfolio = new Portfolio({
      profile_id: profileId,
    });

    await expect(portfolio.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });
  });

  it("should require profile_id", async () => {
    const portfolio = new Portfolio({
      profile_type: "OwnerProfile",
    });

    await expect(portfolio.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });
  });

  it("should reject an unsupported profile_type", async () => {
    const portfolio = new Portfolio({
      profile_type: "User",
      profile_id: profileId,
    });

    await expect(portfolio.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });
  });

  it("should support all allowed profile types", async () => {
    for (const profileType of PORTFOLIO_PROFILE_TYPES) {
      const portfolio = new Portfolio({
        profile_type: profileType,
        profile_id: profileId,
      });

      await expect(portfolio.validate()).resolves.toBeUndefined();
    }
  });

  it("should use profile_type as the profile_id refPath", () => {
    expect(Portfolio.schema.path("profile_id").options.refPath).toBe(
      "profile_type",
    );
  });

  it("should trim string fields", async () => {
    const portfolio = new Portfolio({
      profile_type: "OwnerProfile",
      profile_id: profileId,
      cover_image: " uploads/cover.jpg ",
      avatar_image: " uploads/avatar.jpg ",
      description: " My professional portfolio ",
    });

    await expect(portfolio.validate()).resolves.toBeUndefined();

    expect(portfolio.cover_image).toBe("uploads/cover.jpg");
    expect(portfolio.avatar_image).toBe("uploads/avatar.jpg");
    expect(portfolio.description).toBe("My professional portfolio");
  });

  it("should reject description exceeding 1000 characters", async () => {
    const portfolio = new Portfolio({
      profile_type: "OwnerProfile",
      profile_id: profileId,
      description: "a".repeat(1001),
    });

    await expect(portfolio.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });
  });

  it("should reject cover_image exceeding 2048 characters", async () => {
    const portfolio = new Portfolio({
      profile_type: "OwnerProfile",
      profile_id: profileId,
      cover_image: "a".repeat(2049),
    });

    await expect(portfolio.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });
  });

  it("should reject avatar_image exceeding 2048 characters", async () => {
    const portfolio = new Portfolio({
      profile_type: "OwnerProfile",
      profile_id: profileId,
      avatar_image: "a".repeat(2049),
    });

    await expect(portfolio.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });
  });

  it("should reject unknown root fields", () => {
    expect(
      () =>
        new Portfolio({
          profile_type: "OwnerProfile",
          profile_id: profileId,
          unknown_field: true,
        }),
    ).toThrow(mongoose.Error.StrictModeError);
  });

  it("should enable timestamps", () => {
    expect(Portfolio.schema.options.timestamps).toBe(true);
  });

  it("should make profile_type immutable", () => {
    expect(Portfolio.schema.path("profile_type").options.immutable).toBe(true);
  });

  it("should make profile_id immutable", () => {
    expect(Portfolio.schema.path("profile_id").options.immutable).toBe(true);
  });

  it("should define a unique compound index for profile ownership", () => {
    const indexes = Portfolio.schema.indexes();

    expect(
      indexes.some(
        ([fields, options]) =>
          fields.profile_type === 1 &&
          fields.profile_id === 1 &&
          options.unique === true &&
          options.name === "portfolio_profile_unique",
      ),
    ).toBe(true);
  });

  it("should not contain a service_provider_profile_id field", () => {
    expect(
      Portfolio.schema.path("service_provider_profile_id"),
    ).toBeUndefined();
  });

  it("should not contain a posts field", () => {
    expect(Portfolio.schema.path("posts")).toBeUndefined();
  });

  it("should use the Portfolio model name", () => {
    expect(Portfolio.modelName).toBe("Portfolio");
  });
});


/*
ملاحظة مهمة: الـ Compound Unique Index يضمن عدم وجود معرضين من النوع نفسه للـ Profile نفسه على مستوى قاعدة البيانات بعد إنشاء الفهرس. أما التأكد من أن profile_id يشير فعلياً إلى Profile موجود، فسيكون مسؤولية الـ Service عند إنشاء Portfolio؛ لأن refPath وحده لا يتحقق من وجود الوثيقة المرجعية.

كذلك، تغيير اسم الموديل إلى Portfolio سيغيّر اسم Collection الافتراضي إلى portfolios. وبما أنك أكدت عدم وجود بيانات مخزنة حتى الآن، فهذا التغيير مناسب في هذه المرحلة.
*/
