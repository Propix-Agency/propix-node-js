import { describe, it, expect } from "vitest";
import mongoose from "mongoose";
import locationSchema from "./location.model.js";

const testSchema = new mongoose.Schema({
  location: {
    type: locationSchema,
    default: undefined,
  },
});

const TestLocation = mongoose.model(
  "TestLocation",
  testSchema
);

describe("Location Schema", () => {
  it("should accept valid GeoJSON coordinates", async () => {
    const document = new TestLocation({
      location: {
        type: "Point",
        coordinates: [35.4955, 33.8989],
      },
    });

    await expect(document.validate()).resolves.toBeUndefined();
  });

  it("should reject invalid longitude", async () => {
    const document = new TestLocation({
      location: {
        type: "Point",
        coordinates: [200, 33.8989],
      },
    });

    await expect(document.validate()).rejects.toThrow();
  });

  it("should reject invalid latitude", async () => {
    const document = new TestLocation({
      location: {
        type: "Point",
        coordinates: [35.4955, 100],
      },
    });

    await expect(document.validate()).rejects.toThrow();
  });

    it("should reject non-finite coordinates", async () => {
      const invalidCoordinates = [
        [NaN, 33.8989],
        [35.4955, Infinity],
        [35.4955, -Infinity],
      ];

      for (const coordinates of invalidCoordinates) {
        const document = new TestLocation({
          location: {
            type: "Point",
            coordinates,
          },
        });

        await expect(document.validate()).rejects.toThrow();
      }
    });

  it("should reject coordinates with missing values", async () => {
    const document = new TestLocation({
      location: {
        type: "Point",
        coordinates: [35.4955],
      },
    });

    await expect(document.validate()).rejects.toThrow();
  });

  it("should reject unsupported GeoJSON types", async () => {
    const document = new TestLocation({
      location: {
        type: "Polygon",
        coordinates: [35.4955, 33.8989],
      },
    });

    await expect(document.validate()).rejects.toThrow();
  });

  it("should allow an address without location", async () => {
    const document = new TestLocation({});

    await expect(document.validate()).resolves.toBeUndefined();
  });
});
