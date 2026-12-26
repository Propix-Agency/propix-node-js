import { describe, it, expect } from "vitest";
import mongoose from "mongoose";

import { SUPPORTED_LANGUAGES } from "../shared/localization/localization.constants.js";
import Region from "./region.model.js";

const createLocalizedName = () =>
  new Map(
    SUPPORTED_LANGUAGES.map((language) => [
      language,
      language === "ar" ? "الحمرا" : `Hamra ${language}`,
    ]),
  );

const validRegion = (overrides = {}) =>
  new Region({
    name: createLocalizedName(),
    slug: "hamra",
    city: new mongoose.Types.ObjectId(),
    ...overrides,
  });

describe("Region Model", () => {
  it("should create a valid region with all supported translations", async () => {
    const region = validRegion();

    await expect(region.validate()).resolves.toBeUndefined();
  });

  it("should require a region name", async () => {
    const region = validRegion({ name: undefined });

    await expect(region.validate()).rejects.toThrow();
  });

  it("should require all supported translations for an active region", async () => {
    const name = createLocalizedName();
    name.delete("ar");

    const region = validRegion({ name });

    await expect(region.validate()).rejects.toThrow();
  });

  it("should reject unsupported language keys", async () => {
    const name = createLocalizedName();
    name.set("xx", "Invalid language");

    const region = validRegion({ name });

    await expect(region.validate()).rejects.toThrow();
  });

  it("should trim localized region names", async () => {
    const name = createLocalizedName();
    name.set("en", "  Hamra  ");

    const region = validRegion({ name });

    await region.validate();

    expect(region.name.get("en")).toBe("Hamra");
  });

  it("should require a slug", async () => {
    const region = validRegion({ slug: undefined });

    await expect(region.validate()).rejects.toThrow();
  });

  it("should trim and lowercase the slug", async () => {
    const region = validRegion({ slug: "  HAMRA  " });

    await region.validate();

    expect(region.slug).toBe("hamra");
  });

  it("should accept numbers and hyphen-separated words in the slug", async () => {
    const region = validRegion({ slug: "hamra-123" });

    await expect(region.validate()).resolves.toBeUndefined();
  });

  it("should reject spaces inside the slug", async () => {
    const region = validRegion({ slug: "new hamra" });

    await expect(region.validate()).rejects.toThrow();
  });

  it("should reject underscores in the slug", async () => {
    const region = validRegion({ slug: "new_hamra" });

    await expect(region.validate()).rejects.toThrow();
  });

  it("should reject special characters in the slug", async () => {
    const region = validRegion({ slug: "hamra@region" });

    await expect(region.validate()).rejects.toThrow();
  });

  it("should reject slugs starting with a hyphen", async () => {
    const region = validRegion({ slug: "-hamra" });

    await expect(region.validate()).rejects.toThrow();
  });

  it("should reject slugs ending with a hyphen", async () => {
    const region = validRegion({ slug: "hamra-" });

    await expect(region.validate()).rejects.toThrow();
  });

  it("should reject slugs longer than 100 characters", async () => {
    const region = validRegion({ slug: "a".repeat(101) });

    await expect(region.validate()).rejects.toThrow();
  });

  it("should require a city reference", async () => {
    const region = validRegion({ city: undefined });

    await expect(region.validate()).rejects.toThrow();
  });

  it("should reject invalid city references", async () => {
    const region = validRegion({ city: "invalid-id" });

    await expect(region.validate()).rejects.toThrow();
  });

  it("should default isActive to true", () => {
    const region = validRegion();

    expect(region.isActive).toBe(true);
  });

  it("should mark slug and city as immutable", () => {
    expect(Region.schema.path("slug").options.immutable).toBe(true);
    expect(Region.schema.path("city").options.immutable).toBe(true);
  });

  it("should define a unique city and slug index", () => {
    const indexes = Region.schema.indexes();

    expect(indexes).toContainEqual([
      { city: 1, slug: 1 },
      {
        unique: true,
        name: "region_city_slug_unique",
      },
    ]);
  });

  it("should not define a unique localized name index", () => {
    const indexes = Region.schema.indexes();

    expect(
      indexes.some(
        ([fields, options]) => fields.name === 1 && options.unique === true,
      ),
    ).toBe(false);
  });
});
