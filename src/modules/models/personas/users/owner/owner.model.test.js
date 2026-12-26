
import mongoose from "mongoose";
import { describe, it, expect } from "vitest";

import OwnerProfile from "./owner.model.js";

describe("OwnerProfile Model", () => {
  const validOwner = {
    user_id: new mongoose.Types.ObjectId(),
  };

  it("should create a valid owner profile", () => {
    const owner = new OwnerProfile(validOwner);

    expect(owner.user_id).toEqual(validOwner.user_id);
    expect(owner.business_name).toBeNull();
  });

  it("should require user_id", async () => {
    const owner = new OwnerProfile({});

    await expect(owner.validate()).rejects.toThrow();
  });

  it("should accept a business_name", () => {
    const owner = new OwnerProfile({
      ...validOwner,
      business_name: "Propix Real Estate",
    });

    expect(owner.business_name).toBe("Propix Real Estate");
  });

  it("should allow an owner without a business_name", async () => {
    const owner = new OwnerProfile(validOwner);

    await expect(owner.validate()).resolves.toBeUndefined();
  });

  it("should allow business_name to be null", async () => {
    const owner = new OwnerProfile({
      ...validOwner,
      business_name: null,
    });

    await expect(owner.validate()).resolves.toBeUndefined();
  });

  it("should trim business_name", () => {
    const owner = new OwnerProfile({
      ...validOwner,
      business_name: "  Propix  ",
    });

    expect(owner.business_name).toBe("Propix");
  });

  it("should reject business_name longer than 120 characters", async () => {
    const owner = new OwnerProfile({
      ...validOwner,
      business_name: "A".repeat(121),
    });

    await expect(owner.validate()).rejects.toThrow();
  });

it("should cast a numeric business_name to string", async () => {
  const owner = new OwnerProfile({
    ...validOwner,
    business_name: 123,
  });

  await expect(owner.validate()).resolves.toBeUndefined();

  expect(owner.business_name).toBe("123");
});

  it("should reject unknown root-level fields", () => {
    expect(
      () =>
        new OwnerProfile({
          ...validOwner,
          followers: [],
        }),
    ).toThrow(mongoose.Error.StrictModeError);
  });

  it("should use the User model reference", () => {
    expect(
      OwnerProfile.schema.path("user_id").options.ref,
    ).toBe("User");
  });

  it("should make user_id required and immutable", () => {
    const userIdPath = OwnerProfile.schema.path("user_id");

    expect(userIdPath.isRequired).toBe(true);
    expect(userIdPath.options.immutable).toBe(true);
  });

  it("should define timestamps", () => {
    expect(OwnerProfile.schema.options.timestamps).toBe(true);
  });

  it("should not define the default version key", () => {
    expect(OwnerProfile.schema.options.versionKey).toBe(false);
  });

  it("should define strict throw mode", () => {
    expect(OwnerProfile.schema.options.strict).toBe("throw");
  });

  it("should define a unique user_id index", () => {
    const indexes = OwnerProfile.schema.indexes();

    expect(indexes).toContainEqual([
      { user_id: 1 },
      { unique: true },
    ]);
  });

  it("should register the model as OwnerProfile", () => {
    expect(OwnerProfile.modelName).toBe("OwnerProfile");
  });
});
