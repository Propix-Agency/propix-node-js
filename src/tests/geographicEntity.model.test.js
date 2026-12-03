import { describe, expect, it } from "vitest";
import mongoose from "mongoose";
import GeographicEntity from "../modules/models/geographicEntity/geographicEntity.model.js";

const validCountry = (overrides = {}) => ({
  entityType: "country",
  category: "administrative",
  countryCode: "LB",
  parent: null,
  ancestors: [],
  level: 0,
  names: [
    {
      value: "Lebanon",
      language: "en",
      isPreferred: true,
      source: "geonames",
    },
  ],
  primaryName: "Lebanon",
  normalizedName: "lebanon",
  sourceReferences: [
    {
      source: "geonames",
      sourceId: "272103",
    },
  ],
  ...overrides,
});

describe("GeographicEntity model", () => {
  it("accepts a valid country document", async () => {
    const doc = new GeographicEntity(validCountry());

    await expect(doc.validate()).resolves.toBeUndefined();
  });

  it("rejects an unsupported entity type", async () => {
    const doc = new GeographicEntity(
      validCountry({
        entityType: "province",
      }),
    );

    const error = await doc.validate().then(
      () => null,
      (validationError) => validationError,
    );

    expect(error).toBeInstanceOf(mongoose.Error.ValidationError);
    expect(error.errors.entityType).toBeDefined();
  });

  it("rejects invalid GeoJSON point coordinates", async () => {
    const doc = new GeographicEntity(
      validCountry({
        location: {
          type: "Point",
          coordinates: [36.2, 95],
        },
      }),
    );

    const error = await doc.validate().then(
      () => null,
      (validationError) => validationError,
    );

    expect(error).toBeInstanceOf(mongoose.Error.ValidationError);
    expect(error.errors["location.coordinates"]).toBeDefined();
  });

  it("exposes localized names with primary-name fallback", () => {
    const doc = new GeographicEntity(
      validCountry({
        names: [
          {
            value: "Lebanon",
            language: "en",
            isPreferred: true,
          },
          {
            value: "لبنان",
            language: "ar",
            isPreferred: true,
          },
        ],
      }),
    );

    expect(doc.getName("ar")).toBe("لبنان");
    expect(doc.getName("fr")).toBe("Lebanon");
    expect(doc.getName()).toBe("Lebanon");
  });

  it("checks source references by source and sourceId", () => {
    const doc = new GeographicEntity(validCountry());

    expect(doc.hasSourceReference("geonames", 272103)).toBe(true);
    expect(doc.hasSourceReference("openstreetmap", 272103)).toBe(false);
  });

  it("detects descendants from its ancestors array", () => {
    const ancestorId = new mongoose.Types.ObjectId();

    const doc = new GeographicEntity(
      validCountry({
        ancestors: [ancestorId],
      }),
    );

    expect(doc.isDescendantOf(ancestorId)).toBe(true);

    expect(doc.isDescendantOf(new mongoose.Types.ObjectId())).toBe(false);
  });

  it("has a 2dsphere index for point lookup", () => {
    const indexes = GeographicEntity.schema.indexes();

    expect(indexes.some(([keys]) => keys.location === "2dsphere")).toBe(true);
  });
});
