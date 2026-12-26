import { describe, it, expect } from "vitest";
import mongoose from "mongoose";

import Street from "./street.model.js";

import { SUPPORTED_LANGUAGES } from "../shared/localization/localization.constants.js";

const createLocalizedName = () =>
  new Map(
    SUPPORTED_LANGUAGES.map((language) => [
      language,
      language === "ar" ? "شارع بليس" : `Bliss Street ${language}`,
    ]),
  );

const validStreet = (overrides = {}) =>
  new Street({
    name: createLocalizedName(),
    slug: "bliss-street",
    region: new mongoose.Types.ObjectId(),
    ...overrides,
  });

describe("Street Model", () => {
  it("should create a valid street", async () => {
    const street = validStreet();

    await expect(street.validate()).resolves.toBeUndefined();
  });

  it("should require a street name", async () => {
    const street = validStreet({ name: undefined });

    await expect(street.validate()).rejects.toThrow();
  });

  it("should require all supported translations for an active street", async () => {
    const name = createLocalizedName();
    name.delete("ar");

    const street = validStreet({ name });

    await expect(street.validate()).rejects.toThrow();
  });

  it("should reject unsupported language keys", async () => {
    const name = createLocalizedName();
    name.set("xx", "Unsupported Language");

    const street = validStreet({ name });

    await expect(street.validate()).rejects.toThrow();
  });

  it("should trim localized street names", async () => {
    const name = createLocalizedName();
    name.set("en", "  Bliss Street  ");

    const street = validStreet({ name });

    await street.validate();

    expect(street.name.get("en")).toBe("Bliss Street");
  });

  it("should require a slug", async () => {
    const street = validStreet({ slug: undefined });

    await expect(street.validate()).rejects.toThrow();
  });

  it("should trim and lowercase the slug", async () => {
    const street = validStreet({ slug: "  BLISS-STREET  " });

    await street.validate();

    expect(street.slug).toBe("bliss-street");
  });

  it("should accept numbers and hyphen-separated words in the slug", async () => {
    const street = validStreet({ slug: "street-123" });

    await expect(street.validate()).resolves.toBeUndefined();
  });

  it("should reject spaces inside the slug", async () => {
    const street = validStreet({ slug: "bliss street" });

    await expect(street.validate()).rejects.toThrow();
  });

  it("should reject underscores in the slug", async () => {
    const street = validStreet({ slug: "bliss_street" });

    await expect(street.validate()).rejects.toThrow();
  });

  it("should reject special characters in the slug", async () => {
    const street = validStreet({ slug: "bliss@street" });

    await expect(street.validate()).rejects.toThrow();
  });

  it("should reject slugs starting with a hyphen", async () => {
    const street = validStreet({ slug: "-bliss-street" });

    await expect(street.validate()).rejects.toThrow();
  });

  it("should reject slugs ending with a hyphen", async () => {
    const street = validStreet({ slug: "bliss-street-" });

    await expect(street.validate()).rejects.toThrow();
  });

  it("should reject slugs longer than 100 characters", async () => {
    const street = validStreet({ slug: "a".repeat(101) });

    await expect(street.validate()).rejects.toThrow();
  });

  it("should require a region reference", async () => {
    const street = validStreet({ region: undefined });

    await expect(street.validate()).rejects.toThrow();
  });

  it("should reject invalid region references", async () => {
    const street = validStreet({ region: "invalid-id" });

    await expect(street.validate()).rejects.toThrow();
  });

  it("should default isActive to true", () => {
    const street = validStreet();

    expect(street.isActive).toBe(true);
  });

  it("should mark slug and region as immutable", () => {
    expect(Street.schema.path("slug").options.immutable).toBe(true);
    expect(Street.schema.path("region").options.immutable).toBe(true);
  });

  it("should define a unique region and slug index", () => {
    const indexes = Street.schema.indexes();

    expect(indexes).toContainEqual([
      { region: 1, slug: 1 },
      {
        unique: true,
        name: "street_region_slug_unique",
      },
    ]);
  });

  it("should not define a unique localized name index", () => {
    const indexes = Street.schema.indexes();

    expect(
      indexes.some(
        ([fields, options]) => fields.name === 1 && options.unique === true,
      ),
    ).toBe(false);
  });
});
