import { describe, it, expect } from "vitest";
import mongoose from "mongoose";
import Address from "./address.model.js";

const createId = () => new mongoose.Types.ObjectId();

describe("Address Model", () => {
  it("should create a complete valid address", async () => {
    const address = new Address({
      country: createId(),
      city: createId(),
      region: createId(),
      street: createId(),
      building: createId(),
      floor: "4",
      additionalDetails: "Near the university",
      location: {
        type: "Point",
        coordinates: [35.4955, 33.8989],
      },
    });

    await expect(address.validate()).resolves.toBeUndefined();
  });

  it("should allow an address with only country and city", async () => {
    const address = new Address({
      country: createId(),
      city: createId(),
    });

    await expect(address.validate()).resolves.toBeUndefined();
  });

  it("should allow an address without geographic references", async () => {
    const address = new Address({
      floor: "2",
    });

    await expect(address.validate()).resolves.toBeUndefined();
  });

  it("should require country when city is provided", async () => {
    const address = new Address({
      city: createId(),
    });

    await expect(address.validate()).rejects.toThrow();
  });

  it("should require city when region is provided", async () => {
    const address = new Address({
      country: createId(),
      region: createId(),
    });

    await expect(address.validate()).rejects.toThrow();
  });

  it("should require region when street is provided", async () => {
    const address = new Address({
      country: createId(),
      city: createId(),
      street: createId(),
    });

    await expect(address.validate()).rejects.toThrow();
  });

  it("should require street when building is provided", async () => {
    const address = new Address({
      country: createId(),
      city: createId(),
      region: createId(),
      building: createId(),
    });

    await expect(address.validate()).rejects.toThrow();
  });

  it("should reject invalid geographic references", async () => {
    const address = new Address({
      country: "invalid-id",
    });

    await expect(address.validate()).rejects.toThrow();
  });

  it("should reject invalid location coordinates", async () => {
    const address = new Address({
      country: createId(),
      location: {
        type: "Point",
        coordinates: [200, 33.8989],
      },
    });

    await expect(address.validate()).rejects.toThrow();
  });

  it("should define a 2dsphere index", () => {
    const indexes = Address.schema.indexes();

    expect(
      indexes.some(
        ([fields]) => fields.location === "2dsphere"
      )
    ).toBe(true);
  });

  it("should define a geographic lookup index", () => {
    const indexes = Address.schema.indexes();

    expect(
      indexes.some(
        ([fields]) =>
          fields.country === 1 &&
          fields.city === 1 &&
          fields.region === 1
      )
    ).toBe(true);
  });
});
