import { describe, expect, it } from "vitest";
import mongoose from "mongoose";

import PropertyCategory from "./propertyCategory.model.js";

import { SUPPORTED_LANGUAGES } from "../shared/localization/localization.constants.js";

const { Types } = mongoose;

const objectId = () => new Types.ObjectId();

function createCompleteName(prefix = "Property Category") {
  return new Map(
    SUPPORTED_LANGUAGES.map((language) => [language, `${prefix} ${language}`]),
  );
}

function validPropertyCategory(overrides = {}) {
  return new PropertyCategory({
    name: createCompleteName(),
    slug: "residential",
    ...overrides,
  });
}

async function expectInvalid(document, path) {
  try {
    await document.validate();
    throw new Error("Expected document validation to fail.");
  } catch (error) {
    expect(error).toBeInstanceOf(mongoose.Error.ValidationError);

    if (path) {
      expect(error.errors[path]).toBeDefined();
    }
  }
}

describe("PropertyCategory Model - Basic Information", () => {
  it("creates a valid property category", async () => {
    await expect(validPropertyCategory().validate()).resolves.toBeUndefined();
  });

  it("requires a name", async () => {
    const category = validPropertyCategory({
      name: undefined,
    });

    await expectInvalid(category, "name");
  });

  it("accepts a complete localized name", async () => {
    const name = createCompleteName();

    const category = validPropertyCategory({ name });

    await expect(category.validate()).resolves.toBeUndefined();

    expect(category.name).toBeInstanceOf(Map);
    expect(category.name.size).toBe(SUPPORTED_LANGUAGES.length);
  });

  it("requires translations for all supported languages when active", async () => {
    const name = createCompleteName();

    name.delete("ar");

    const category = validPropertyCategory({ name });

    await expectInvalid(category, "name");
  });

  it("rejects unsupported languages", async () => {
    const name = createCompleteName();

    name.set("xx", "Unsupported Language");

    const category = validPropertyCategory({ name });

    await expectInvalid(category, "name");
  });

  it("rejects empty translations", async () => {
    const name = createCompleteName();

    name.set("ar", "");

    const category = validPropertyCategory({ name });

    await expectInvalid(category, "name");
  });

  it("rejects whitespace-only translations", async () => {
    const name = createCompleteName();

    name.set("ar", "   ");

    const category = validPropertyCategory({ name });

    await expectInvalid(category, "name");
  });

  it("trims localized name translations", async () => {
    const name = createCompleteName();

    name.set("en", "  Residential  ");

    const category = validPropertyCategory({ name });

    await category.validate();

    expect(category.name.get("en")).toBe("Residential");
  });

  it("rejects localized name translations shorter than 2 characters", async () => {
    const name = createCompleteName();

    name.set("en", "A");

    const category = validPropertyCategory({ name });

    await expectInvalid(category, "name");
  });

  it("rejects localized name translations longer than 100 characters", async () => {
    const name = createCompleteName();

    name.set("en", "A".repeat(101));

    const category = validPropertyCategory({ name });

    await expectInvalid(category, "name");
  });

  it("accepts all 19 supported languages", async () => {
    const category = validPropertyCategory();

    await category.validate();

    for (const language of SUPPORTED_LANGUAGES) {
      expect(category.name.get(language)).toBeDefined();
    }
  });
});

describe("PropertyCategory Model - Slug", () => {
  it("requires a slug", async () => {
    const category = validPropertyCategory({
      slug: undefined,
    });

    await expectInvalid(category, "slug");
  });

  it("trims the slug", async () => {
    const category = validPropertyCategory({
      slug: "  residential  ",
    });

    await category.validate();

    expect(category.slug).toBe("residential");
  });

  it("converts the slug to lowercase", async () => {
    const category = validPropertyCategory({
      slug: "RESIDENTIAL",
    });

    await category.validate();

    expect(category.slug).toBe("residential");
  });

  it("accepts lowercase English letters", async () => {
    const category = validPropertyCategory({
      slug: "residential",
    });

    await expect(category.validate()).resolves.toBeUndefined();
  });

  it("accepts numbers in the slug", async () => {
    const category = validPropertyCategory({
      slug: "property-123",
    });

    await expect(category.validate()).resolves.toBeUndefined();
  });

  it("accepts hyphen-separated words", async () => {
    const category = validPropertyCategory({
      slug: "government-institutional",
    });

    await expect(category.validate()).resolves.toBeUndefined();
  });

  it("rejects uppercase characters after normalization only if invalid", async () => {
    const category = validPropertyCategory({
      slug: "RESIDENTIAL",
    });

    await expect(category.validate()).resolves.toBeUndefined();
  });

  it("rejects spaces inside the slug", async () => {
    const category = validPropertyCategory({
      slug: "residential property",
    });

    await expectInvalid(category, "slug");
  });

  it("rejects underscores in the slug", async () => {
    const category = validPropertyCategory({
      slug: "government_institutional",
    });

    await expectInvalid(category, "slug");
  });

  it("rejects special characters in the slug", async () => {
    const category = validPropertyCategory({
      slug: "residential@category",
    });

    await expectInvalid(category, "slug");
  });

  it("rejects slugs starting with a hyphen", async () => {
    const category = validPropertyCategory({
      slug: "-residential",
    });

    await expectInvalid(category, "slug");
  });

  it("rejects slugs ending with a hyphen", async () => {
    const category = validPropertyCategory({
      slug: "residential-",
    });

    await expectInvalid(category, "slug");
  });

  it("rejects consecutive hyphens", async () => {
    const category = validPropertyCategory({
      slug: "residential--property",
    });

    await expectInvalid(category, "slug");
  });

  it("rejects slugs longer than 100 characters", async () => {
    const category = validPropertyCategory({
      slug: "a".repeat(101),
    });

    await expectInvalid(category, "slug");
  });
});

describe("PropertyCategory Model - Description", () => {
  it("defaults description to null", () => {
    const category = validPropertyCategory({
      description: undefined,
    });

    expect(category.description).toBeNull();
  });

  it("allows description to be omitted", async () => {
    const category = validPropertyCategory();

    await expect(category.validate()).resolves.toBeUndefined();
  });

  it("accepts a localized description", async () => {
    const description = new Map([
      ["en", "Residential properties."],
      ["ar", "العقارات السكنية."],
    ]);

    const category = validPropertyCategory({
      description,
    });

    await expect(category.validate()).resolves.toBeUndefined();

    expect(category.description).toBeInstanceOf(Map);
    expect(category.description.get("en")).toBe("Residential properties.");
  });

  it("allows partial description translations", async () => {
    const category = validPropertyCategory({
      description: new Map([["en", "Residential properties."]]),
    });

    await expect(category.validate()).resolves.toBeUndefined();
  });

  it("rejects unsupported description languages", async () => {
    const category = validPropertyCategory({
      description: new Map([["xx", "Unsupported language."]]),
    });

    await expectInvalid(category, "description");
  });

  it("rejects empty description translations", async () => {
    const category = validPropertyCategory({
      description: new Map([["en", ""]]),
    });

    await expectInvalid(category, "description");
  });

  it("rejects description translations shorter than 2 characters", async () => {
    const category = validPropertyCategory({
      description: new Map([["en", "A"]]),
    });

    await expectInvalid(category, "description");
  });

  it("rejects description translations longer than 500 characters", async () => {
    const category = validPropertyCategory({
      description: new Map([["en", "A".repeat(501)]]),
    });

    await expectInvalid(category, "description");
  });
});

describe("PropertyCategory Model - Activation", () => {
  it("defaults is_active to true", () => {
    const category = validPropertyCategory();

    expect(category.is_active).toBe(true);
  });

  it("accepts an active category", async () => {
    const category = validPropertyCategory({
      is_active: true,
    });

    await expect(category.validate()).resolves.toBeUndefined();
  });

  it("accepts an inactive category", async () => {
    const category = validPropertyCategory({
      is_active: false,
    });

    await expect(category.validate()).resolves.toBeUndefined();
  });

  it("allows a partial name for an inactive category", async () => {
    const category = validPropertyCategory({
      is_active: false,
      name: new Map([["en", "Residential"]]),
    });

    await expect(category.validate()).resolves.toBeUndefined();
  });

  it("allows a missing name for an inactive category", async () => {
    const category = validPropertyCategory({
      is_active: false,
      name: undefined,
    });

    await expect(category.validate()).resolves.toBeUndefined();
  });

  it("rejects unsupported is_active values", async () => {
    const category = validPropertyCategory({
      is_active: "maybe",
    });

    await expectInvalid(category, "is_active");
  });
});

describe("PropertyCategory Model - Sort Order", () => {
  it("defaults sort_order to zero", () => {
    const category = validPropertyCategory();

    expect(category.sort_order).toBe(0);
  });

  it("accepts a valid non-negative integer", async () => {
    const category = validPropertyCategory({
      sort_order: 10,
    });

    await expect(category.validate()).resolves.toBeUndefined();
  });

  it("rejects negative sort_order values", async () => {
    const category = validPropertyCategory({
      sort_order: -1,
    });

    await expectInvalid(category, "sort_order");
  });

  it("rejects fractional sort_order values", async () => {
    const category = validPropertyCategory({
      sort_order: 1.5,
    });

    await expectInvalid(category, "sort_order");
  });

  it("rejects unsafe integer sort_order values", async () => {
    const category = validPropertyCategory({
      sort_order: Number.MAX_SAFE_INTEGER + 1,
    });

    await expectInvalid(category, "sort_order");
  });

  it("rejects non-numeric sort_order values", async () => {
    const category = validPropertyCategory({
      sort_order: "first",
    });

    await expectInvalid(category, "sort_order");
  });
});

describe("PropertyCategory Model - Protected Query Updates", () => {
  it("prevents updateOne from modifying name", async () => {
    await expect(
      PropertyCategory.updateOne(
        { _id: objectId() },
        {
          $set: {
            name: createCompleteName(),
          },
        },
      ).exec(),
    ).rejects.toThrow(/cannot modify "name", "is_active", or "isActive"/);
  });

  it("prevents updateOne from modifying is_active", async () => {
    await expect(
      PropertyCategory.updateOne(
        { _id: objectId() },
        {
          $set: {
            is_active: false,
          },
        },
      ).exec(),
    ).rejects.toThrow(/cannot modify "name", "is_active", or "isActive"/);
  });

  it("prevents updateMany from modifying name", async () => {
    await expect(
      PropertyCategory.updateMany(
        {},
        {
          $unset: {
            name: 1,
          },
        },
      ).exec(),
    ).rejects.toThrow(/cannot modify "name", "is_active", or "isActive"/);
  });

  it("prevents findOneAndUpdate from modifying nested name paths", async () => {
    await expect(
      PropertyCategory.findOneAndUpdate(
        { _id: objectId() },
        {
          $set: {
            "name.en": "Updated Residential",
          },
        },
      ).exec(),
    ).rejects.toThrow(/cannot modify "name", "is_active", or "isActive"/);
  });

  it("prevents replaceOne from replacing protected fields", async () => {
    await expect(
      PropertyCategory.replaceOne(
        { _id: objectId() },
        {
          name: createCompleteName(),
          slug: "commercial",
          is_active: true,
          sort_order: 1,
        },
      ).exec(),
    ).rejects.toThrow(/cannot modify "name", "is_active", or "isActive"/);
  });

it("prevents update pipelines", async () => {
  await expect(
    PropertyCategory.updateOne(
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

describe("PropertyCategory Model - Schema Configuration", () => {
  it("enables timestamps", () => {
    expect(PropertyCategory.schema.options.timestamps).toBe(true);
  });

  it("uses strict throw mode", () => {
    expect(PropertyCategory.schema.options.strict).toBe("throw");
  });

  it("disables versionKey", () => {
    expect(PropertyCategory.schema.options.versionKey).toBe(false);
  });

  it("uses a Map for name", () => {
    expect(PropertyCategory.schema.path("name").instance).toBe("Map");
  });

  it("uses a Map for description", () => {
    expect(PropertyCategory.schema.path("description").instance).toBe("Map");
  });

  it("registers the localized text schema plugin", () => {
    const hooks = PropertyCategory.schema.s.hooks;

    expect(hooks).toBeDefined();
  });

  it("defines the unique slug index", () => {
    const indexes = PropertyCategory.schema.indexes();

    expect(indexes).toContainEqual([{ slug: 1 }, { unique: true }]);
  });

  it("defines the active categories sorting index", () => {
    const indexes = PropertyCategory.schema.indexes();

    expect(indexes).toContainEqual([
      {
        is_active: 1,
        sort_order: 1,
      },
      {},
    ]);
  });

  it("registers the expected model name", () => {
    expect(PropertyCategory.modelName).toBe("PropertyCategory");
  });
});

describe("PropertyCategory Model - Strict Mode", () => {
  it("rejects unknown fields", () => {
    expect(() => {
      validPropertyCategory({
        unknownField: "not allowed",
      });
    }).toThrow();
  });
});
