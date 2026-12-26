
import mongoose from "mongoose";
import { describe, it, expect } from "vitest";

import ServiceProviderProfile, {
  SERVICE_PROVIDER_AVAILABILITY_STATUSES,
  SERVICE_PROVIDER_PAYMENT_CURRENCIES,
  SERVICE_PROVIDER_PAYMENT_METHODS,
} from "./serviceProvider.model.js";

describe("ServiceProviderProfile Model", () => {
  const validServiceProvider = {
    user_id: new mongoose.Types.ObjectId(),
    languages: ["ar", "en"],
  };

  it("should create a valid service provider profile", async () => {
    const profile = new ServiceProviderProfile(validServiceProvider);

    await expect(profile.validate()).resolves.toBeUndefined();
  });

  it("should require user_id", async () => {
    const profile = new ServiceProviderProfile({
      languages: ["ar"],
    });

    await expect(profile.validate()).rejects.toThrow();
  });

  it("should use the User model reference", () => {
    expect(
      ServiceProviderProfile.schema.path("user_id").options.ref,
    ).toBe("User");
  });

  it("should make user_id required and immutable", () => {
    const userIdPath = ServiceProviderProfile.schema.path("user_id");

    expect(userIdPath.isRequired).toBe(true);
    expect(userIdPath.options.immutable).toBe(true);
  });

  it("should default business_name to null", () => {
    const profile = new ServiceProviderProfile(validServiceProvider);

    expect(profile.business_name).toBeNull();
  });

  it("should trim business_name", () => {
    const profile = new ServiceProviderProfile({
      ...validServiceProvider,
      business_name: "  Propix Services  ",
    });

    expect(profile.business_name).toBe("Propix Services");
  });

  it("should reject business_name longer than 120 characters", async () => {
    const profile = new ServiceProviderProfile({
      ...validServiceProvider,
      business_name: "A".repeat(121),
    });

    await expect(profile.validate()).rejects.toThrow();
  });

  it("should default bio to null", () => {
    const profile = new ServiceProviderProfile(validServiceProvider);

    expect(profile.bio).toBeNull();
  });

  it("should trim bio", () => {
    const profile = new ServiceProviderProfile({
      ...validServiceProvider,
      bio: "  Professional service provider  ",
    });

    expect(profile.bio).toBe("Professional service provider");
  });

  it("should reject bio longer than 500 characters", async () => {
    const profile = new ServiceProviderProfile({
      ...validServiceProvider,
      bio: "A".repeat(501),
    });

    await expect(profile.validate()).rejects.toThrow();
  });

  it("should require languages", async () => {
    const profile = new ServiceProviderProfile({
      user_id: validServiceProvider.user_id,
    });

    await expect(profile.validate()).rejects.toThrow();
  });

  it("should reject an empty languages array", async () => {
    const profile = new ServiceProviderProfile({
      ...validServiceProvider,
      languages: [],
    });

    await expect(profile.validate()).rejects.toThrow();
  });

  it("should normalize languages by trimming and converting to lowercase", () => {
    const profile = new ServiceProviderProfile({
      ...validServiceProvider,
      languages: [" AR ", " EN "],
    });

    expect(profile.languages).toEqual(["ar", "en"]);
  });

  it("should accept multiple languages", async () => {
    const profile = new ServiceProviderProfile({
      ...validServiceProvider,
      languages: ["ar", "en", "fr"],
    });

    await expect(profile.validate()).resolves.toBeUndefined();
  });

  it("should reject an empty language value", async () => {
    const profile = new ServiceProviderProfile({
      ...validServiceProvider,
      languages: ["ar", "   "],
    });

    await expect(profile.validate()).rejects.toThrow();
  });

  it("should use available as the default availability status", () => {
    const profile = new ServiceProviderProfile(validServiceProvider);

    expect(profile.availability_status).toBe("available");
  });

  it("should accept all supported availability statuses", async () => {
    for (const status of SERVICE_PROVIDER_AVAILABILITY_STATUSES) {
      const profile = new ServiceProviderProfile({
        ...validServiceProvider,
        availability_status: status,
      });

      await expect(profile.validate()).resolves.toBeUndefined();
    }
  });

  it("should reject an unsupported availability status", async () => {
    const profile = new ServiceProviderProfile({
      ...validServiceProvider,
      availability_status: "offline",
    });

    await expect(profile.validate()).rejects.toThrow();
  });

  it("should use USD as the default payment currency", () => {
    const profile = new ServiceProviderProfile(validServiceProvider);

    expect(profile.payment_currency).toBe("USD");
  });

  it("should accept all supported payment currencies", async () => {
    for (const currency of SERVICE_PROVIDER_PAYMENT_CURRENCIES) {
      const profile = new ServiceProviderProfile({
        ...validServiceProvider,
        payment_currency: currency,
      });

      await expect(profile.validate()).resolves.toBeUndefined();
    }
  });

  it("should reject an unsupported payment currency", async () => {
    const profile = new ServiceProviderProfile({
      ...validServiceProvider,
      payment_currency: "EUR",
    });

    await expect(profile.validate()).rejects.toThrow();
  });

  it("should default payment_methods to an empty array", () => {
    const profile = new ServiceProviderProfile(validServiceProvider);

    expect(profile.payment_methods).toEqual([]);
  });

  it("should accept all supported payment methods", async () => {
    const profile = new ServiceProviderProfile({
      ...validServiceProvider,
      payment_methods: SERVICE_PROVIDER_PAYMENT_METHODS,
    });

    await expect(profile.validate()).resolves.toBeUndefined();
  });

  it("should reject an unsupported payment method", async () => {
    const profile = new ServiceProviderProfile({
      ...validServiceProvider,
      payment_methods: ["Cash", "Cryptocurrency"],
    });

    await expect(profile.validate()).rejects.toThrow();
  });

  it("should accept multiple payment methods", async () => {
    const profile = new ServiceProviderProfile({
      ...validServiceProvider,
      payment_methods: ["Cash", "Whish Money", "OMT Pay"],
    });

    await expect(profile.validate()).resolves.toBeUndefined();
  });

  it("should allow customizing all profile settings together", async () => {
    const profile = new ServiceProviderProfile({
      ...validServiceProvider,
      business_name: "Propix Services",
      bio: "Professional service provider",
      availability_status: "busy",
      payment_currency: "LBP",
      payment_methods: ["Cash", "OMT Pay"],
    });

    await expect(profile.validate()).resolves.toBeUndefined();

    expect(profile.business_name).toBe("Propix Services");
    expect(profile.bio).toBe("Professional service provider");
    expect(profile.availability_status).toBe("busy");
    expect(profile.payment_currency).toBe("LBP");
    expect(profile.payment_methods).toEqual(["Cash", "OMT Pay"]);
  });

  it("should reject unknown root-level fields", () => {
    expect(
      () =>
        new ServiceProviderProfile({
          ...validServiceProvider,
          booking_required: true,
        }),
    ).toThrow(mongoose.Error.StrictModeError);
  });

  it("should define timestamps", () => {
    expect(ServiceProviderProfile.schema.options.timestamps).toBe(true);
  });

  it("should not define the default version key", () => {
    expect(ServiceProviderProfile.schema.options.versionKey).toBe(false);
  });

  it("should define strict throw mode", () => {
    expect(ServiceProviderProfile.schema.options.strict).toBe("throw");
  });

  it("should define a unique user_id index", () => {
    const indexes = ServiceProviderProfile.schema.indexes();

    expect(indexes).toContainEqual([
      { user_id: 1 },
      { unique: true },
    ]);
  });

  it("should expose the supported availability statuses", () => {
    expect(SERVICE_PROVIDER_AVAILABILITY_STATUSES).toEqual([
      "available",
      "busy",
      "unavailable",
    ]);
  });

  it("should expose the supported payment currencies", () => {
    expect(SERVICE_PROVIDER_PAYMENT_CURRENCIES).toEqual([
      "USD",
      "LBP",
    ]);
  });

  it("should expose the supported payment methods", () => {
    expect(SERVICE_PROVIDER_PAYMENT_METHODS).toEqual([
      "Cash",
      "Credit Card",
      "Bank Transfer",
      "PayPal",
      "Whish Money",
      "OMT Pay",
      "Other",
    ]);
  });

  it("should register the model as ServiceProviderProfile", () => {
    expect(ServiceProviderProfile.modelName).toBe(
      "ServiceProviderProfile",
    );
  });
});
