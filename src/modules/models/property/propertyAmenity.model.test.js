import mongoose from "mongoose";
import { describe, expect, it } from "vitest";

import { SUPPORTED_LANGUAGES } from "../shared/localization/localization.constants.js";
import PropertyAmenity from "./propertyAmenity.model.js";

async function validateDocument(document) {
  try {
    await document.validate();
    return undefined;
  } catch (error) {
    return error;
  }
}

const createLocalizedMap = (value = "Test Translation") =>
  new Map(SUPPORTED_LANGUAGES.map((language) => [language, value]));

function validAmenity(overrides = {}) {
  return new PropertyAmenity({
    name: createLocalizedMap("Parking"),
    slug: "parking",
    description: undefined,
    is_active: true,
    sort_order: 0,
    ...overrides,
  });
}

describe("PropertyAmenity Model", () => {
  describe("Basic Information", () => {
    it("creates a valid property amenity", async () => {
      const amenity = validAmenity();

      expect(await validateDocument(amenity)).toBeUndefined();
    });

    it("requires a name when active", async () => {
      const amenity = validAmenity({
        name: undefined,
      });

      expect((await validateDocument(amenity))?.errors.name).toBeDefined();
    });

    it("accepts a complete localized name", async () => {
      const amenity = validAmenity({
        name: createLocalizedMap("Parking"),
      });

      expect(await validateDocument(amenity)).toBeUndefined();
    });

    it("requires translations for all supported languages when active", async () => {
      const amenity = validAmenity({
        name: new Map([
          ["en", "Parking"],
          ["ar", "موقف سيارات"],
        ]),
      });

      expect((await validateDocument(amenity))?.errors.name).toBeDefined();
    });

    it("rejects unsupported name languages", async () => {
      const name = createLocalizedMap("Parking");
      name.set("xx", "Unknown");

      const amenity = validAmenity({ name });

      expect((await validateDocument(amenity))?.errors.name).toBeDefined();
    });

    it("rejects empty name translations", async () => {
      const name = createLocalizedMap("Parking");
      name.set("en", "");

      const amenity = validAmenity({ name });

      expect((await validateDocument(amenity))?.errors.name).toBeDefined();
    });

    it("rejects whitespace-only name translations", async () => {
      const name = createLocalizedMap("Parking");
      name.set("en", "   ");

      const amenity = validAmenity({ name });

      expect((await validateDocument(amenity))?.errors.name).toBeDefined();
    });

    it("trims localized name translations", async () => {
      const amenity = validAmenity({
        name: createLocalizedMap("  Parking  "),
      });

      expect(await validateDocument(amenity)).toBeUndefined();
      expect(amenity.name.get("en")).toBe("Parking");
    });

    it("rejects localized name translations shorter than 2 characters", async () => {
      const amenity = validAmenity({
        name: createLocalizedMap("A"),
      });

      expect((await validateDocument(amenity))?.errors.name).toBeDefined();
    });

    it("rejects localized name translations longer than 100 characters", async () => {
      const amenity = validAmenity({
        name: createLocalizedMap("A".repeat(101)),
      });

      expect((await validateDocument(amenity))?.errors.name).toBeDefined();
    });

    it("accepts all 19 supported languages", async () => {
      const amenity = validAmenity({
        name: createLocalizedMap("Parking"),
      });

      expect(await validateDocument(amenity)).toBeUndefined();
      expect(amenity.name.size).toBe(19);
    });
  });

  describe("Slug", () => {
    it("requires a slug", async () => {
      const amenity = validAmenity({
        slug: undefined,
      });

      expect((await validateDocument(amenity))?.errors.slug).toBeDefined();
    });

    it("trims the slug", async () => {
      const amenity = validAmenity({
        slug: "  parking  ",
      });

      expect(await validateDocument(amenity)).toBeUndefined();
      expect(amenity.slug).toBe("parking");
    });

    it("converts the slug to lowercase", async () => {
      const amenity = validAmenity({
        slug: "PARKING",
      });

      expect(await validateDocument(amenity)).toBeUndefined();
      expect(amenity.slug).toBe("parking");
    });

    it("accepts lowercase English letters", async () => {
      const amenity = validAmenity({
        slug: "parking",
      });

      expect(await validateDocument(amenity)).toBeUndefined();
    });

    it("accepts numbers in the slug", async () => {
      const amenity = validAmenity({
        slug: "parking-2",
      });

      expect(await validateDocument(amenity)).toBeUndefined();
    });

    it("accepts hyphen-separated words", async () => {
      const amenity = validAmenity({
        slug: "solar-power",
      });

      expect(await validateDocument(amenity)).toBeUndefined();
    });

    it("rejects spaces inside the slug", async () => {
      const amenity = validAmenity({
        slug: "solar power",
      });

      expect((await validateDocument(amenity))?.errors.slug).toBeDefined();
    });

    it("rejects underscores in the slug", async () => {
      const amenity = validAmenity({
        slug: "solar_power",
      });

      expect((await validateDocument(amenity))?.errors.slug).toBeDefined();
    });

    it("rejects special characters in the slug", async () => {
      const amenity = validAmenity({
        slug: "parking@home",
      });

      expect((await validateDocument(amenity))?.errors.slug).toBeDefined();
    });

    it("rejects slugs starting with a hyphen", async () => {
      const amenity = validAmenity({
        slug: "-parking",
      });

      expect((await validateDocument(amenity))?.errors.slug).toBeDefined();
    });

    it("rejects slugs ending with a hyphen", async () => {
      const amenity = validAmenity({
        slug: "parking-",
      });

      expect((await validateDocument(amenity))?.errors.slug).toBeDefined();
    });

    it("rejects consecutive hyphens", async () => {
      const amenity = validAmenity({
        slug: "solar--power",
      });

      expect((await validateDocument(amenity))?.errors.slug).toBeDefined();
    });

    it("rejects slugs longer than 100 characters", async () => {
      const amenity = validAmenity({
        slug: "a".repeat(101),
      });

      expect((await validateDocument(amenity))?.errors.slug).toBeDefined();
    });
  });

  describe("Description", () => {
    it("defaults description to undefined", () => {
      const amenity = validAmenity();

      expect(amenity.description).toBeUndefined();
    });

    it("allows description to be omitted", async () => {
      const amenity = validAmenity({
        description: undefined,
      });

      expect(await validateDocument(amenity)).toBeUndefined();
    });

    it("accepts a localized description", async () => {
      const amenity = validAmenity({
        description: createLocalizedMap("Private parking space"),
      });

      expect(await validateDocument(amenity)).toBeUndefined();
    });

    it("allows partial description translations", async () => {
      const amenity = validAmenity({
        description: new Map([
          ["en", "Private parking space"],
          ["ar", "موقف سيارات خاص"],
        ]),
      });

      expect(await validateDocument(amenity)).toBeUndefined();
    });

    it("rejects unsupported description languages", async () => {
      const amenity = validAmenity({
        description: new Map([
          ["en", "Private parking space"],
          ["xx", "Unknown"],
        ]),
      });

      expect(
        (await validateDocument(amenity))?.errors.description,
      ).toBeDefined();
    });

    it("rejects empty description translations", async () => {
      const amenity = validAmenity({
        description: new Map([["en", ""]]),
      });

      expect(
        (await validateDocument(amenity))?.errors.description,
      ).toBeDefined();
    });

    it("rejects description translations shorter than 2 characters", async () => {
      const amenity = validAmenity({
        description: new Map([["en", "A"]]),
      });

      expect(
        (await validateDocument(amenity))?.errors.description,
      ).toBeDefined();
    });

    it("rejects description translations longer than 500 characters", async () => {
      const amenity = validAmenity({
        description: new Map([["en", "A".repeat(501)]]),
      });

      expect(
        (await validateDocument(amenity))?.errors.description,
      ).toBeDefined();
    });
  });

  describe("Activation", () => {
    it("defaults is_active to true", () => {
      const amenity = validAmenity({
        is_active: undefined,
      });

      expect(amenity.is_active).toBe(true);
    });

    it("accepts an active amenity", async () => {
      const amenity = validAmenity({
        is_active: true,
      });

      expect(await validateDocument(amenity)).toBeUndefined();
    });

    it("accepts an inactive amenity", async () => {
      const amenity = validAmenity({
        is_active: false,
      });

      expect(await validateDocument(amenity)).toBeUndefined();
    });

    it("allows a partial name for an inactive amenity", async () => {
      const amenity = validAmenity({
        is_active: false,
        name: new Map([["en", "Parking"]]),
      });

      expect(await validateDocument(amenity)).toBeUndefined();
    });

    it("allows a missing name for an inactive amenity", async () => {
      const amenity = validAmenity({
        is_active: false,
        name: undefined,
      });

      expect(await validateDocument(amenity)).toBeUndefined();
    });

    it("rejects unsupported is_active values", async () => {
      const amenity = validAmenity({
        is_active: "maybe",
      });

      expect((await validateDocument(amenity))?.errors.is_active).toBeDefined();
    });
  });

  describe("Sort Order", () => {
    it("defaults sort_order to zero", () => {
      const amenity = validAmenity({
        sort_order: undefined,
      });

      expect(amenity.sort_order).toBe(0);
    });

    it("accepts a valid non-negative integer", async () => {
      const amenity = validAmenity({
        sort_order: 10,
      });

      expect(await validateDocument(amenity)).toBeUndefined();
    });

    it("accepts zero as a valid sort order", async () => {
      const amenity = validAmenity({
        sort_order: 0,
      });

      expect(await validateDocument(amenity)).toBeUndefined();
    });

    it("rejects negative sort_order values", async () => {
      const amenity = validAmenity({
        sort_order: -1,
      });

      expect(
        (await validateDocument(amenity))?.errors.sort_order,
      ).toBeDefined();
    });

    it("rejects fractional sort_order values", async () => {
      const amenity = validAmenity({
        sort_order: 1.5,
      });

      expect(
        (await validateDocument(amenity))?.errors.sort_order,
      ).toBeDefined();
    });

    it("rejects unsafe integer sort_order values", async () => {
      const amenity = validAmenity({
        sort_order: Number.MAX_SAFE_INTEGER + 1,
      });

      expect(
        (await validateDocument(amenity))?.errors.sort_order,
      ).toBeDefined();
    });

    it("rejects non-numeric sort_order values", async () => {
      const amenity = validAmenity({
        sort_order: "invalid",
      });

      expect(
        (await validateDocument(amenity))?.errors.sort_order,
      ).toBeDefined();
    });
  });

  describe("Protected Query Updates", () => {
    it("prevents updateOne from modifying name", async () => {
      await expect(
        PropertyAmenity.updateOne(
          { _id: new mongoose.Types.ObjectId() },
          { $set: { name: createLocalizedMap("Updated") } },
        ).exec(),
      ).rejects.toThrow(/cannot modify "name", "is_active", or "isActive"/);
    });

    it("prevents updateOne from modifying is_active", async () => {
      await expect(
        PropertyAmenity.updateOne(
          { _id: new mongoose.Types.ObjectId() },
          { $set: { is_active: false } },
        ).exec(),
      ).rejects.toThrow(/cannot modify "name", "is_active", or "isActive"/);
    });

    it("prevents updateMany from modifying name", async () => {
      await expect(
        PropertyAmenity.updateMany(
          {},
          { $set: { name: createLocalizedMap("Updated") } },
        ).exec(),
      ).rejects.toThrow(/cannot modify "name", "is_active", or "isActive"/);
    });

    it("prevents findOneAndUpdate from modifying nested name paths", async () => {
      await expect(
        PropertyAmenity.findOneAndUpdate(
          { _id: new mongoose.Types.ObjectId() },
          { $set: { "name.en": "Updated" } },
        ).exec(),
      ).rejects.toThrow(/cannot modify "name", "is_active", or "isActive"/);
    });

    it("prevents replaceOne from replacing protected fields", async () => {
      await expect(
        PropertyAmenity.replaceOne(
          { _id: new mongoose.Types.ObjectId() },
          {
            name: createLocalizedMap("Updated"),
            slug: "updated",
            is_active: true,
            sort_order: 0,
          },
        ).exec(),
      ).rejects.toThrow(/cannot modify "name", "is_active", or "isActive"/);
    });

    it("prevents update pipelines", async () => {
      await expect(
        PropertyAmenity.updateOne(
          { _id: new mongoose.Types.ObjectId() },
          [
            {
              $set: {
                is_active: false,
              },
            },
          ],
          {
            updatePipeline: true,
          },
        ).exec(),
      ).rejects.toThrow(/cannot modify "name", "is_active", or "isActive"/);
    });
  });

  describe("Schema Configuration", () => {
    it("enables timestamps", () => {
      expect(PropertyAmenity.schema.options.timestamps).toBe(true);
    });

    it("uses strict throw mode", () => {
      expect(PropertyAmenity.schema.options.strict).toBe("throw");
    });

    it("disables versionKey", () => {
      expect(PropertyAmenity.schema.options.versionKey).toBe(false);
    });

    it("uses a Map for name", () => {
      expect(PropertyAmenity.schema.path("name").instance).toBe("Map");
    });

    it("uses a Map for description", () => {
      expect(PropertyAmenity.schema.path("description").instance).toBe("Map");
    });

    it("registers the localized text schema plugin", () => {
      expect(
        PropertyAmenity.schema.plugins.some(
          ({ fn }) => fn.name === "localizedTextSchemaPlugin",
        ),
      ).toBe(true);
    });

    it("defines the unique slug index", () => {
      const indexes = PropertyAmenity.schema.indexes();

      expect(indexes).toContainEqual([{ slug: 1 }, { unique: true }]);
    });

    it("defines the active amenities sorting index", () => {
      const indexes = PropertyAmenity.schema.indexes();

      expect(indexes).toContainEqual([
        {
          is_active: 1,
          sort_order: 1,
        },
        {},
      ]);
    });

    it("registers the expected model name", () => {
      expect(PropertyAmenity.modelName).toBe("PropertyAmenity");
    });
  });

  describe("Strict Mode", () => {
    it("rejects unknown fields", () => {
      expect(
        () =>
          new PropertyAmenity({
            ...validAmenity().toObject(),
            unknown_field: "not allowed",
          }),
      ).toThrow();
    });
  });
});
