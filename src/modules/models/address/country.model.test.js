import { describe, it, expect } from "vitest";
import mongoose from "mongoose";

import Country from "./country.model.js";

import { SUPPORTED_LANGUAGES } from "../shared/localization/localization.constants.js";

const createLocalizedName = () =>
  new Map(
    SUPPORTED_LANGUAGES.map((language) => [
      language,
      language === "ar" ? "لبنان" : `Lebanon ${language}`,
    ]),
  );

const validCountry = (overrides = {}) =>
  new Country({
    name: createLocalizedName(),
    code: "LB",
    ...overrides,
  });

describe("Country Model", () => {
  it("should create a valid country", async () => {
    const country = validCountry();

    await expect(country.validate()).resolves.toBeUndefined();
  });

  it("should require a country name", async () => {
    const country = validCountry({
      name: undefined,
    });

    await expect(country.validate()).rejects.toThrow();
  });

  it("should require translations for all supported languages", async () => {
    const name = createLocalizedName();
    name.delete("ar");

    const country = validCountry({ name });

    await expect(country.validate()).rejects.toThrow();
  });

  it("should reject unsupported languages", async () => {
    const name = createLocalizedName();
    name.set("xx", "Unsupported Language");

    const country = validCountry({ name });

    await expect(country.validate()).rejects.toThrow();
  });

  it("should trim localized country names", async () => {
    const name = createLocalizedName();
    name.set("en", "  Lebanon  ");

    const country = validCountry({ name });

    await country.validate();

    expect(country.name.get("en")).toBe("Lebanon");
  });

  it("should accept all 19 supported languages", async () => {
    const country = validCountry();

    await country.validate();

    expect(country.name).toBeInstanceOf(Map);
    expect(country.name.size).toBe(SUPPORTED_LANGUAGES.length);

    for (const language of SUPPORTED_LANGUAGES) {
      expect(country.name.get(language)).toBeDefined();
    }
  });

  it("should require a country code", async () => {
    const country = validCountry({
      code: undefined,
    });

    await expect(country.validate()).rejects.toThrow();
  });

  it("should convert country codes to uppercase", async () => {
    const country = validCountry({
      code: "lb",
    });

    await country.validate();

    expect(country.code).toBe("LB");
  });

  it("should reject country codes longer than two characters", async () => {
    const country = validCountry({
      code: "LBN",
    });

    await expect(country.validate()).rejects.toThrow();
  });

  it("should reject country codes shorter than two characters", async () => {
    const country = validCountry({
      code: "L",
    });

    await expect(country.validate()).rejects.toThrow();
  });

  it("should reject country codes containing numbers", async () => {
    const country = validCountry({
      code: "L1",
    });

    await expect(country.validate()).rejects.toThrow();
  });

  it("should trim country codes", async () => {
    const country = validCountry({
      code: " LB ",
    });

    await country.validate();

    expect(country.code).toBe("LB");
  });

  it("should default isActive to true", () => {
    const country = validCountry();

    expect(country.isActive).toBe(true);
  });

  it("should define a unique country code index", () => {
    const indexes = Country.schema.indexes();

    expect(indexes).toContainEqual([
      { code: 1 },
      {
        unique: true,
        name: "country_code_unique",
      },
    ]);
  });

  it("should not define a unique name index", () => {
    const indexes = Country.schema.indexes();

    expect(
      indexes.some(
        ([fields, options]) => fields.name === 1 && options.unique === true,
      ),
    ).toBe(false);
  });
});
