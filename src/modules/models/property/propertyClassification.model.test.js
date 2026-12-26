import mongoose from "mongoose";
import { describe, expect, it } from "vitest";

import { SUPPORTED_LANGUAGES } from "../shared/localization/localization.constants.js";
import PropertyClassification from "./propertyClassification.model.js";

async function validateDocument(document) {
  try {
    await document.validate();
    return undefined;
  } catch (error) {
    return error;
  }
}

const { Types } = mongoose;

const objectId = () => new Types.ObjectId();

const createLocalizedMap = (value = "Test Translation") =>
  new Map(SUPPORTED_LANGUAGES.map((language) => [language, value]));

function validClassification(overrides = {}) {
  return new PropertyClassification({
    category_id: objectId(),
    name: createLocalizedMap("Apartment"),
    slug: "apartment",
    description: undefined,
    is_active: true,
    sort_order: 0,
    ...overrides,
  });
}

describe("PropertyClassification Model", () => {
  describe("Basic Information", () => {
    it("creates a valid property classification", async () => {
      const classification = validClassification();

      expect(await validateDocument(classification)).toBeUndefined();
    });

    it("requires category_id", async () => {
      const classification = validClassification({
        category_id: undefined,
      });

      expect(
        (await validateDocument(classification))?.errors.category_id,
      ).toBeDefined();
    });

    it("accepts a valid category ObjectId", async () => {
      const categoryId = objectId();

      const classification = validClassification({
        category_id: categoryId,
      });

      expect(await validateDocument(classification)).toBeUndefined();
      expect(classification.category_id).toEqual(categoryId);
    });

    it("rejects an invalid category ObjectId", async () => {
      const classification = validClassification({
        category_id: "invalid-object-id",
      });

      expect(
        (await validateDocument(classification))?.errors.category_id,
      ).toBeDefined();
    });

    it("requires a name when active", async () => {
      const classification = validClassification({
        name: undefined,
      });

      expect(
        (await validateDocument(classification))?.errors.name,
      ).toBeDefined();
    });

    it("accepts a complete localized name", async () => {
      const classification = validClassification({
        name: createLocalizedMap("Apartment"),
      });

      expect(await validateDocument(classification)).toBeUndefined();
    });

    it("requires translations for all supported languages when active", async () => {
      const classification = validClassification({
        name: new Map([
          ["en", "Apartment"],
          ["ar", "شقة"],
        ]),
      });

      expect(
        (await validateDocument(classification))?.errors.name,
      ).toBeDefined();
    });

    it("rejects unsupported name languages", async () => {
      const name = createLocalizedMap("Apartment");
      name.set("xx", "Unknown");

      const classification = validClassification({ name });

      expect(
        (await validateDocument(classification))?.errors.name,
      ).toBeDefined();
    });

    it("rejects empty name translations", async () => {
      const name = createLocalizedMap("Apartment");
      name.set("en", "");

      const classification = validClassification({ name });

      expect(
        (await validateDocument(classification))?.errors.name,
      ).toBeDefined();
    });

    it("rejects whitespace-only name translations", async () => {
      const name = createLocalizedMap("Apartment");
      name.set("en", "   ");

      const classification = validClassification({ name });

      expect(
        (await validateDocument(classification))?.errors.name,
      ).toBeDefined();
    });

    it("trims localized name translations", async () => {
      const classification = validClassification({
        name: createLocalizedMap("  Apartment  "),
      });

      expect(await validateDocument(classification)).toBeUndefined();
      expect(classification.name.get("en")).toBe("Apartment");
    });

    it("rejects localized name translations shorter than 2 characters", async () => {
      const classification = validClassification({
        name: createLocalizedMap("A"),
      });

      expect(
        (await validateDocument(classification))?.errors.name,
      ).toBeDefined();
    });

    it("rejects localized name translations longer than 100 characters", async () => {
      const classification = validClassification({
        name: createLocalizedMap("A".repeat(101)),
      });

      expect(
        (await validateDocument(classification))?.errors.name,
      ).toBeDefined();
    });

    it("accepts all 19 supported languages", async () => {
      const classification = validClassification({
        name: createLocalizedMap("Apartment"),
      });

      expect(await validateDocument(classification)).toBeUndefined();
      expect(classification.name.size).toBe(19);
    });
  });

  describe("Category Relationship", () => {
    it("uses an ObjectId for category_id", () => {
      const path = PropertyClassification.schema.path("category_id");

      expect(path.instance).toBe("ObjectId");
    });

    it("references the PropertyCategory model", () => {
      const path = PropertyClassification.schema.path("category_id");

      expect(path.options.ref).toBe("PropertyCategory");
    });

    it("makes category_id required", () => {
      const path = PropertyClassification.schema.path("category_id");

      expect(path.isRequired).toBe(true);
    });

    it("makes category_id immutable", () => {
      const path = PropertyClassification.schema.path("category_id");

      expect(path.options.immutable).toBe(true);
    });

    it("does not allow a missing category_id for inactive classifications", async () => {
      const classification = validClassification({
        category_id: undefined,
        is_active: false,
      });

      expect(
        (await validateDocument(classification))?.errors.category_id,
      ).toBeDefined();
    });
  });

  describe("Slug", () => {
    it("requires a slug", async () => {
      const classification = validClassification({
        slug: undefined,
      });

      expect(
        (await validateDocument(classification))?.errors.slug,
      ).toBeDefined();
    });

    it("trims the slug", async () => {
      const classification = validClassification({
        slug: "  apartment  ",
      });

      expect(await validateDocument(classification)).toBeUndefined();
      expect(classification.slug).toBe("apartment");
    });

    it("converts the slug to lowercase", async () => {
      const classification = validClassification({
        slug: "APARTMENT",
      });

      expect(await validateDocument(classification)).toBeUndefined();
      expect(classification.slug).toBe("apartment");
    });

    it("accepts lowercase English letters", async () => {
      const classification = validClassification({
        slug: "apartment",
      });

      expect(await validateDocument(classification)).toBeUndefined();
    });

    it("accepts numbers in the slug", async () => {
      const classification = validClassification({
        slug: "apartment-2",
      });

      expect(await validateDocument(classification)).toBeUndefined();
    });

    it("accepts hyphen-separated words", async () => {
      const classification = validClassification({
        slug: "luxury-apartment",
      });

      expect(await validateDocument(classification)).toBeUndefined();
    });

    it("rejects spaces inside the slug", async () => {
      const classification = validClassification({
        slug: "luxury apartment",
      });

      expect(
        (await validateDocument(classification))?.errors.slug,
      ).toBeDefined();
    });

    it("rejects underscores in the slug", async () => {
      const classification = validClassification({
        slug: "luxury_apartment",
      });

      expect(
        (await validateDocument(classification))?.errors.slug,
      ).toBeDefined();
    });

    it("rejects special characters in the slug", async () => {
      const classification = validClassification({
        slug: "apartment@home",
      });

      expect(
        (await validateDocument(classification))?.errors.slug,
      ).toBeDefined();
    });

    it("rejects slugs starting with a hyphen", async () => {
      const classification = validClassification({
        slug: "-apartment",
      });

      expect(
        (await validateDocument(classification))?.errors.slug,
      ).toBeDefined();
    });

    it("rejects slugs ending with a hyphen", async () => {
      const classification = validClassification({
        slug: "apartment-",
      });

      expect(
        (await validateDocument(classification))?.errors.slug,
      ).toBeDefined();
    });

    it("rejects consecutive hyphens", async () => {
      const classification = validClassification({
        slug: "luxury--apartment",
      });

      expect(
        (await validateDocument(classification))?.errors.slug,
      ).toBeDefined();
    });

    it("rejects slugs longer than 100 characters", async () => {
      const classification = validClassification({
        slug: "a".repeat(101),
      });

      expect(
        (await validateDocument(classification))?.errors.slug,
      ).toBeDefined();
    });
  });

  describe("Description", () => {
    it("defaults description to undefined", () => {
      const classification = validClassification();

      expect(classification.description).toBeUndefined();
    });

    it("allows description to be omitted", async () => {
      const classification = validClassification({
        description: undefined,
      });

      expect(await validateDocument(classification)).toBeUndefined();
    });

    it("accepts a localized description", async () => {
      const classification = validClassification({
        description: createLocalizedMap("A residential apartment"),
      });

      expect(await validateDocument(classification)).toBeUndefined();
    });

    it("allows partial description translations", async () => {
      const classification = validClassification({
        description: new Map([
          ["en", "A residential apartment"],
          ["ar", "شقة سكنية"],
        ]),
      });

      expect(await validateDocument(classification)).toBeUndefined();
    });

    it("rejects unsupported description languages", async () => {
      const description = new Map([
        ["en", "A residential apartment"],
        ["xx", "Unknown"],
      ]);

      const classification = validClassification({ description });

      expect(
        (await validateDocument(classification))?.errors.description,
      ).toBeDefined();
    });

    it("rejects empty description translations", async () => {
      const classification = validClassification({
        description: new Map([["en", ""]]),
      });

      expect(
        (await validateDocument(classification))?.errors.description,
      ).toBeDefined();
    });

    it("rejects description translations shorter than 2 characters", async () => {
      const classification = validClassification({
        description: new Map([["en", "A"]]),
      });

      expect(
        (await validateDocument(classification))?.errors.description,
      ).toBeDefined();
    });

    it("rejects description translations longer than 500 characters", async () => {
      const classification = validClassification({
        description: new Map([["en", "A".repeat(501)]]),
      });

      expect(
        (await validateDocument(classification))?.errors.description,
      ).toBeDefined();
    });
  });

  describe("Activation", () => {
    it("defaults is_active to true", () => {
      const classification = validClassification({
        is_active: undefined,
      });

      expect(classification.is_active).toBe(true);
    });

    it("accepts an active classification", async () => {
      const classification = validClassification({
        is_active: true,
      });

      expect(await validateDocument(classification)).toBeUndefined();
    });

    it("accepts an inactive classification", async () => {
      const classification = validClassification({
        is_active: false,
      });

      expect(await validateDocument(classification)).toBeUndefined();
    });

    it("allows a partial name for an inactive classification", async () => {
      const classification = validClassification({
        is_active: false,
        name: new Map([["en", "Apartment"]]),
      });

      expect(await validateDocument(classification)).toBeUndefined();
    });

    it("allows a missing name for an inactive classification", async () => {
      const classification = validClassification({
        is_active: false,
        name: undefined,
      });

      expect(await validateDocument(classification)).toBeUndefined();
    });

    it("rejects unsupported is_active values", async () => {
      const classification = validClassification({
        is_active: "maybe",
      });

      expect(
        (await validateDocument(classification))?.errors.is_active,
      ).toBeDefined();
    });
  });

  describe("Sort Order", () => {
    it("defaults sort_order to zero", () => {
      const classification = validClassification({
        sort_order: undefined,
      });

      expect(classification.sort_order).toBe(0);
    });

    it("accepts a valid non-negative integer", async () => {
      const classification = validClassification({
        sort_order: 10,
      });

      expect(await validateDocument(classification)).toBeUndefined();
    });

    it("accepts zero as a valid sort order", async () => {
      const classification = validClassification({
        sort_order: 0,
      });

      expect(await validateDocument(classification)).toBeUndefined();
    });

    it("rejects negative sort_order values", async () => {
      const classification = validClassification({
        sort_order: -1,
      });

      expect(
        (await validateDocument(classification))?.errors.sort_order,
      ).toBeDefined();
    });

    it("rejects fractional sort_order values", async () => {
      const classification = validClassification({
        sort_order: 1.5,
      });

      expect(
        (await validateDocument(classification))?.errors.sort_order,
      ).toBeDefined();
    });

    it("rejects unsafe integer sort_order values", async () => {
      const classification = validClassification({
        sort_order: Number.MAX_SAFE_INTEGER + 1,
      });

      expect(
        (await validateDocument(classification))?.errors.sort_order,
      ).toBeDefined();
    });

    it("rejects non-numeric sort_order values", async () => {
      const classification = validClassification({
        sort_order: "invalid",
      });

      expect(
        (await validateDocument(classification))?.errors.sort_order,
      ).toBeDefined();
    });
  });

  describe("Protected Query Updates", () => {
    it("prevents updateOne from modifying name", async () => {
      await expect(
        PropertyClassification.updateOne(
          { _id: objectId() },
          { $set: { name: createLocalizedMap("Updated") } },
        ).exec(),
      ).rejects.toThrow(/cannot modify "name", "is_active", or "isActive"/);
    });

    it("prevents updateOne from modifying is_active", async () => {
      await expect(
        PropertyClassification.updateOne(
          { _id: objectId() },
          { $set: { is_active: false } },
        ).exec(),
      ).rejects.toThrow(/cannot modify "name", "is_active", or "isActive"/);
    });

    it("prevents updateMany from modifying name", async () => {
      await expect(
        PropertyClassification.updateMany(
          {},
          { $set: { name: createLocalizedMap("Updated") } },
        ).exec(),
      ).rejects.toThrow(/cannot modify "name", "is_active", or "isActive"/);
    });

    it("prevents findOneAndUpdate from modifying nested name paths", async () => {
      await expect(
        PropertyClassification.findOneAndUpdate(
          { _id: objectId() },
          { $set: { "name.en": "Updated" } },
        ).exec(),
      ).rejects.toThrow(/cannot modify "name", "is_active", or "isActive"/);
    });

    it("prevents replaceOne from replacing protected fields", async () => {
      await expect(
        PropertyClassification.replaceOne(
          { _id: objectId() },
          {
            category_id: objectId(),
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
        PropertyClassification.updateOne(
          { _id: objectId() },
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
      expect(PropertyClassification.schema.options.timestamps).toBe(true);
    });

    it("uses strict throw mode", () => {
      expect(PropertyClassification.schema.options.strict).toBe("throw");
    });

    it("disables versionKey", () => {
      expect(PropertyClassification.schema.options.versionKey).toBe(false);
    });

    it("uses an ObjectId for category_id", () => {
      expect(PropertyClassification.schema.path("category_id").instance).toBe(
        "ObjectId",
      );
    });

    it("uses a Map for name", () => {
      expect(PropertyClassification.schema.path("name").instance).toBe("Map");
    });

    it("uses a Map for description", () => {
      expect(PropertyClassification.schema.path("description").instance).toBe(
        "Map",
      );
    });

    it("registers the localized text schema plugin", () => {
      expect(
        PropertyClassification.schema.plugins.some(
          ({ fn }) => fn.name === "localizedTextSchemaPlugin",
        ),
      ).toBe(true);
    });

    it("defines the unique category and slug index", () => {
      const indexes = PropertyClassification.schema.indexes();

      expect(indexes).toContainEqual([
        { category_id: 1, slug: 1 },
        { unique: true },
      ]);
    });

    it("defines the active classifications sorting index", () => {
      const indexes = PropertyClassification.schema.indexes();

      expect(indexes).toContainEqual([
        {
          category_id: 1,
          is_active: 1,
          sort_order: 1,
        },
        {},
      ]);
    });

    it("registers the expected model name", () => {
      expect(PropertyClassification.modelName).toBe("PropertyClassification");
    });
  });

  describe("Strict Mode", () => {
    it("rejects unknown fields", () => {
      expect(
        () =>
          new PropertyClassification({
            ...validClassification().toObject(),
            unknown_field: "not allowed",
          }),
      ).toThrow();
    });
  });
});
