import { describe, it, expect } from "vitest";
import mongoose from "mongoose";

import City from "./city.model.js";

import { SUPPORTED_LANGUAGES } from "../shared/localization/localization.constants.js";

const createLocalizedName = () =>
  new Map(
    SUPPORTED_LANGUAGES.map((language) => [
      language,
      language === "ar" ? "بيروت" : `Beirut ${language}`,
    ]),
  );

const validCity = (overrides = {}) =>
  new City({
    name: createLocalizedName(),
    slug: "beirut",
    country: new mongoose.Types.ObjectId(),
    ...overrides,
  });

describe("City Model", () => {
  it("should create a valid city", async () => {
    const city = validCity();

    await expect(city.validate()).resolves.toBeUndefined();
  });

  it("should require a city name", async () => {
    const city = validCity({ name: undefined });

    await expect(city.validate()).rejects.toThrow();
  });

  it("should require translations for all supported languages", async () => {
    const name = createLocalizedName();
    name.delete("ar");

    const city = validCity({ name });

    await expect(city.validate()).rejects.toThrow();
  });

  it("should reject unsupported languages", async () => {
    const name = createLocalizedName();
    name.set("xx", "Unsupported Language");

    const city = validCity({ name });

    await expect(city.validate()).rejects.toThrow();
  });

  it("should trim localized city names", async () => {
    const name = createLocalizedName();
    name.set("en", "  Beirut  ");

    const city = validCity({ name });

    await city.validate();

    expect(city.name.get("en")).toBe("Beirut");
  });

  it("should require a slug", async () => {
    const city = validCity({ slug: undefined });

    await expect(city.validate()).rejects.toThrow();
  });

  it("should trim and lowercase the slug", async () => {
    const city = validCity({ slug: "  BEIRUT  " });

    await city.validate();

    expect(city.slug).toBe("beirut");
  });

  it("should accept numbers and hyphen-separated words in the slug", async () => {
    const city = validCity({ slug: "city-123" });

    await expect(city.validate()).resolves.toBeUndefined();
  });

  it("should reject spaces inside the slug", async () => {
    const city = validCity({ slug: "new beirut" });

    await expect(city.validate()).rejects.toThrow();
  });

  it("should reject underscores in the slug", async () => {
    const city = validCity({ slug: "new_beirut" });

    await expect(city.validate()).rejects.toThrow();
  });

  it("should reject special characters in the slug", async () => {
    const city = validCity({ slug: "beirut@city" });

    await expect(city.validate()).rejects.toThrow();
  });

  it("should reject slugs starting with a hyphen", async () => {
    const city = validCity({ slug: "-beirut" });

    await expect(city.validate()).rejects.toThrow();
  });

  it("should reject slugs ending with a hyphen", async () => {
    const city = validCity({ slug: "beirut-" });

    await expect(city.validate()).rejects.toThrow();
  });

  it("should reject slugs longer than 100 characters", async () => {
    const city = validCity({ slug: "a".repeat(101) });

    await expect(city.validate()).rejects.toThrow();
  });

  it("should require a country reference", async () => {
    const city = validCity({ country: undefined });

    await expect(city.validate()).rejects.toThrow();
  });

  it("should accept only valid ObjectId references", async () => {
    const city = validCity({ country: "invalid-id" });

    await expect(city.validate()).rejects.toThrow();
  });

  it("should default isActive to true", () => {
    const city = validCity();

    expect(city.isActive).toBe(true);
  });

  it("should mark slug and country as immutable", () => {
    expect(City.schema.path("slug").options.immutable).toBe(true);
    expect(City.schema.path("country").options.immutable).toBe(true);
  });

  it("should define a unique country and slug index", () => {
    const indexes = City.schema.indexes();

    expect(indexes).toContainEqual([
      { country: 1, slug: 1 },
      {
        unique: true,
        name: "city_country_slug_unique",
      },
    ]);
  });

  it("should not define a unique localized name index", () => {
    const indexes = City.schema.indexes();

    expect(
      indexes.some(
        ([fields, options]) => fields.name === 1 && options.unique === true,
      ),
    ).toBe(false);
  });
});
