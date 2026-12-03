import { describe, expect, it } from "vitest";
import mongoose from "mongoose";
import Address from "../modules/models/address/address.model.js";

describe("Address model", () => {
  it("requires a country and a Point location", async () => {
    const doc = new Address({});

    const error = await doc.validate().then(
      () => null,
      (validationError) => validationError,
    );

    expect(error).toBeInstanceOf(mongoose.Error.ValidationError);
    expect(error.errors.country).toBeDefined();
    expect(error.errors["location.coordinates"]).toBeDefined();
  });

  it("rejects coordinates outside longitude/latitude bounds", async () => {
    const doc = new Address({
      country: new mongoose.Types.ObjectId(),
      location: {
        type: "Point",
        coordinates: [181, 33],
      },
    });

    const error = await doc.validate().then(
      () => null,
      (validationError) => validationError,
    );

    expect(error).toBeInstanceOf(mongoose.Error.ValidationError);
    expect(error.errors["location.coordinates"]).toBeDefined();
  });

  it("exposes coordinate helpers", () => {
    const doc = new Address({
      country: new mongoose.Types.ObjectId(),
      location: {
        type: "Point",
        coordinates: [35.5, 33.9],
      },
    });

    expect(doc.coordinates).toEqual([35.5, 33.9]);
    expect(doc.getCoordinates()).toEqual([35.5, 33.9]);
  });

  it("formats safely when geographic references are not populated", () => {
    const doc = new Address({
      country: new mongoose.Types.ObjectId(),
      location: {
        type: "Point",
        coordinates: [35.5, 33.9],
      },
      street: "Hamra Street",
      addressLine1: "Building 12",
    });

    expect(doc.format()).toBe("Building 12, Hamra Street");
    expect(doc.format()).not.toMatch(/\[object Object\]/);
  });

  it("has a 2dsphere index for nearby searches", () => {
    const indexes = Address.schema.indexes();

    expect(indexes.some(([keys]) => keys.location === "2dsphere")).toBe(true);
  });
});
