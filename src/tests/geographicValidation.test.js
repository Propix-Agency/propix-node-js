import { describe, expect, it } from "vitest";
import mongoose from "mongoose";

import {
  GeographicValidationError,
  validateCoordinates,
  validateGeographicEntityInput,
  validateGeographicHierarchy,
  validateAddressInput,
} from "../modules/validations/geographic/geographicValidation.js";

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
    },
  ],
  primaryName: "Lebanon",
  normalizedName: "lebanon",
  ...overrides,
});

const getThrownError = (callback) => {
  try {
    callback();
    return null;
  } catch (error) {
    return error;
  }
};

const getRejectedError = async (promise) =>
  promise.then(
    () => null,
    (error) => error,
  );

describe("Geographic validation", () => {
  it("validateCoordinates accepts valid longitude/latitude pairs", () => {
    expect(validateCoordinates([35.5, 33.9])).toBe(true);
    expect(validateCoordinates([-180, -90])).toBe(true);
    expect(validateCoordinates([180, 90])).toBe(true);
  });

  it("validateCoordinates rejects invalid, non-finite, or reversed data", () => {
    expect(validateCoordinates([181, 33])).toBe(false);
    expect(validateCoordinates([35, 91])).toBe(false);
    expect(validateCoordinates([35])).toBe(false);
    expect(validateCoordinates(["35", 33])).toBe(false);
    expect(validateCoordinates([NaN, 33])).toBe(false);
  });

  it("validateGeographicEntityInput accepts a valid country payload", () => {
    expect(validateGeographicEntityInput(validCountry())).toBe(true);
  });

  it("validateGeographicEntityInput rejects duplicate source references", () => {
    const payload = validCountry({
      sourceReferences: [
        {
          source: "geonames",
          sourceId: "272103",
        },
        {
          source: "geonames",
          sourceId: "272103",
        },
      ],
    });

    const error = getThrownError(() => validateGeographicEntityInput(payload));

    expect(error).toBeInstanceOf(GeographicValidationError);
  });

  it("validateGeographicEntityInput rejects invalid Point and invalid country code", () => {
    const payload = validCountry({
      countryCode: "LBN",
      location: {
        type: "Point",
        coordinates: [35, 100],
      },
    });

    const error = getThrownError(() => validateGeographicEntityInput(payload));

    expect(error).toBeInstanceOf(GeographicValidationError);
    expect(error.details).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: "countryCode" }),
        expect.objectContaining({ field: "location" }),
      ]),
    );
  });

  it("validateGeographicHierarchy accepts a country without a parent", async () => {
    const result = await validateGeographicHierarchy(validCountry());

    expect(result).toBe(true);
  });

  it("validateGeographicHierarchy rejects a country with a parent without querying MongoDB", async () => {
    const payload = validCountry({
      parent: new mongoose.Types.ObjectId(),
    });

    const Model = {
      findById() {
        throw new Error(
          "MongoDB must not be queried when local hierarchy validation already fails.",
        );
      },
    };

    const error = await getRejectedError(
      validateGeographicHierarchy(payload, { Model }),
    );

    expect(error).toBeInstanceOf(GeographicValidationError);
    expect(error.details).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          field: "parent",
          message: "A country cannot have a parent entity.",
        }),
      ]),
    );
  });

  it("validateGeographicHierarchy rejects a country with ancestors", async () => {
    const payload = validCountry({
      ancestors: [new mongoose.Types.ObjectId()],
    });

    const Model = {
      findById() {
        throw new Error(
          "MongoDB must not be queried for an invalid country hierarchy.",
        );
      },
    };

    const error = await getRejectedError(
      validateGeographicHierarchy(payload, { Model }),
    );

    expect(error).toBeInstanceOf(GeographicValidationError);
    expect(error.details).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: "ancestors" })]),
    );
  });

  it("validateGeographicHierarchy rejects a country with an invalid level", async () => {
    const payload = validCountry({
      level: 1,
    });

    const Model = {
      findById() {
        throw new Error(
          "MongoDB must not be queried for an invalid country level.",
        );
      },
    };

    const error = await getRejectedError(
      validateGeographicHierarchy(payload, { Model }),
    );

    expect(error).toBeInstanceOf(GeographicValidationError);
    expect(error.details).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: "level" })]),
    );
  });

  it("validateAddressInput accepts a valid address payload", () => {
    const result = validateAddressInput({
      country: new mongoose.Types.ObjectId(),
      location: {
        type: "Point",
        coordinates: [35.5, 33.9],
      },
      street: "Hamra Street",
    });

    expect(result).toBe(true);
  });

  it("validateAddressInput rejects invalid references and coordinates", () => {
    const error = getThrownError(() =>
      validateAddressInput({
        country: "not-an-object-id",
        location: {
          type: "Point",
          coordinates: [35.5, 95],
        },
      }),
    );

    expect(error).toBeInstanceOf(GeographicValidationError);
  });
});
