import { describe, it, expect } from "vitest";
import mongoose from "mongoose";

import Building from "./building.model.js";

import { SUPPORTED_LANGUAGES } from "../shared/localization/localization.constants.js";

const createLocalizedName = () =>
  new Map(
    SUPPORTED_LANGUAGES.map((language) => [
      language,
      language === "ar" ? "المبنى 25" : `Building 25 ${language}`,
    ]),
  );

const validBuilding = (overrides = {}) =>
  new Building({
    name: createLocalizedName(),
    slug: "building-25",
    street: new mongoose.Types.ObjectId(),
    ...overrides,
  });

describe("Building Model", () => {
  it("should create a valid building", async () => {
    const building = validBuilding();

    await expect(building.validate()).resolves.toBeUndefined();
  });

  it("should require a building name", async () => {
    const building = validBuilding({ name: undefined });

    await expect(building.validate()).rejects.toThrow();
  });

  it("should require all supported translations for an active building", async () => {
    const name = createLocalizedName();
    name.delete("ar");

    const building = validBuilding({ name });

    await expect(building.validate()).rejects.toThrow();
  });

  it("should reject unsupported language keys", async () => {
    const name = createLocalizedName();
    name.set("xx", "Unsupported Language");

    const building = validBuilding({ name });

    await expect(building.validate()).rejects.toThrow();
  });

  it("should trim localized building names", async () => {
    const name = createLocalizedName();
    name.set("en", "  Building 25  ");

    const building = validBuilding({ name });

    await building.validate();

    expect(building.name.get("en")).toBe("Building 25");
  });

  it("should require a slug", async () => {
    const building = validBuilding({ slug: undefined });

    await expect(building.validate()).rejects.toThrow();
  });

  it("should trim and lowercase the slug", async () => {
    const building = validBuilding({ slug: "  BUILDING-25  " });

    await building.validate();

    expect(building.slug).toBe("building-25");
  });

  it("should accept numbers and hyphen-separated words in the slug", async () => {
    const building = validBuilding({ slug: "building-25-a" });

    await expect(building.validate()).resolves.toBeUndefined();
  });

  it("should reject spaces inside the slug", async () => {
    const building = validBuilding({ slug: "building 25" });

    await expect(building.validate()).rejects.toThrow();
  });

  it("should reject underscores in the slug", async () => {
    const building = validBuilding({ slug: "building_25" });

    await expect(building.validate()).rejects.toThrow();
  });

  it("should reject special characters in the slug", async () => {
    const building = validBuilding({ slug: "building@25" });

    await expect(building.validate()).rejects.toThrow();
  });

  it("should reject slugs starting with a hyphen", async () => {
    const building = validBuilding({ slug: "-building-25" });

    await expect(building.validate()).rejects.toThrow();
  });

  it("should reject slugs ending with a hyphen", async () => {
    const building = validBuilding({ slug: "building-25-" });

    await expect(building.validate()).rejects.toThrow();
  });

  it("should reject slugs longer than 100 characters", async () => {
    const building = validBuilding({ slug: "a".repeat(101) });

    await expect(building.validate()).rejects.toThrow();
  });

  it("should require a street reference", async () => {
    const building = validBuilding({ street: undefined });

    await expect(building.validate()).rejects.toThrow();
  });

  it("should reject invalid street references", async () => {
    const building = validBuilding({ street: "invalid-id" });

    await expect(building.validate()).rejects.toThrow();
  });

  it("should default isActive to true", () => {
    const building = validBuilding();

    expect(building.isActive).toBe(true);
  });

  it("should mark slug and street as immutable", () => {
    expect(Building.schema.path("slug").options.immutable).toBe(true);
    expect(Building.schema.path("street").options.immutable).toBe(true);
  });

  it("should define a unique street and slug index", () => {
    const indexes = Building.schema.indexes();

    expect(indexes).toContainEqual([
      { street: 1, slug: 1 },
      {
        unique: true,
        name: "building_street_slug_unique",
      },
    ]);
  });

  it("should not define a unique localized name index", () => {
    const indexes = Building.schema.indexes();

    expect(
      indexes.some(
        ([fields, options]) => fields.name === 1 && options.unique === true,
      ),
    ).toBe(false);
  });
});
