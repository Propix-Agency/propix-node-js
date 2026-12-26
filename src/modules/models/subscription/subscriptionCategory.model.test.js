
import { describe, expect, it } from "vitest";
import mongoose from "mongoose";

import SubscriptionCategory from "./subscriptionCategory.model.js";

import { SUPPORTED_LANGUAGES } from "../shared/localization/localization.constants.js";

const { Types } = mongoose;

const objectId = () => new Types.ObjectId();

function createCompleteName(prefix = "Subscription Category") {
  return new Map(
    SUPPORTED_LANGUAGES.map((language) => [
      language,
      `${prefix} ${language}`,
    ]),
  );
}

function validSubscriptionCategory(overrides = {}) {
  return new SubscriptionCategory({
    name: createCompleteName(),
    slug: "search",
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

describe("SubscriptionCategory Model - Basic Information", () => {
  it("creates a valid subscription category", async () => {
    await expect(
      validSubscriptionCategory().validate(),
    ).resolves.toBeUndefined();
  });

  it("requires a name when active", async () => {
    const category = validSubscriptionCategory({
      name: undefined,
    });

    await expectInvalid(category, "name");
  });

  it("accepts a complete localized name", async () => {
    const category = validSubscriptionCategory({
      name: createCompleteName(),
    });

    await category.validate();

    expect(category.name).toBeInstanceOf(Map);
    expect(category.name.size).toBe(SUPPORTED_LANGUAGES.length);
  });

  it("requires translations for all supported languages when active", async () => {
    const name = createCompleteName();
    name.delete("ar");

    const category = validSubscriptionCategory({ name });

    await expectInvalid(category, "name");
  });

  it("rejects unsupported languages in name", async () => {
    const name = createCompleteName();
    name.set("xx", "Unsupported Language");

    const category = validSubscriptionCategory({ name });

    await expectInvalid(category, "name");
  });

  it("rejects empty name translations", async () => {
    const name = createCompleteName();
    name.set("ar", "");

    const category = validSubscriptionCategory({ name });

    await expectInvalid(category, "name");
  });

  it("rejects whitespace-only name translations", async () => {
    const name = createCompleteName();
    name.set("ar", "   ");

    const category = validSubscriptionCategory({ name });

    await expectInvalid(category, "name");
  });

  it("trims localized name translations", async () => {
    const name = createCompleteName();
    name.set("en", "  Search Plans  ");

    const category = validSubscriptionCategory({ name });

    await category.validate();

    expect(category.name.get("en")).toBe("Search Plans");
  });

  it("rejects name translations shorter than 2 characters", async () => {
    const name = createCompleteName();
    name.set("en", "A");

    const category = validSubscriptionCategory({ name });

    await expectInvalid(category, "name");
  });

  it("rejects name translations longer than 100 characters", async () => {
    const name = createCompleteName();
    name.set("en", "A".repeat(101));

    const category = validSubscriptionCategory({ name });

    await expectInvalid(category, "name");
  });

  it("supports all 19 supported languages", async () => {
    const category = validSubscriptionCategory();

    await category.validate();

    for (const language of SUPPORTED_LANGUAGES) {
      expect(category.name.get(language)).toBeDefined();
    }
  });
});

describe("SubscriptionCategory Model - Slug", () => {
  it("requires a slug", async () => {
    const category = validSubscriptionCategory({
      slug: undefined,
    });

    await expectInvalid(category, "slug");
  });

  it("trims the slug", async () => {
    const category = validSubscriptionCategory({
      slug: "  search-plans  ",
    });

    await category.validate();

    expect(category.slug).toBe("search-plans");
  });

  it("converts the slug to lowercase", async () => {
    const category = validSubscriptionCategory({
      slug: "SEARCH-PLANS",
    });

    await category.validate();

    expect(category.slug).toBe("search-plans");
  });

  it("accepts lowercase English letters", async () => {
    const category = validSubscriptionCategory({
      slug: "search",
    });

    await expect(category.validate()).resolves.toBeUndefined();
  });

  it("accepts numbers in the slug", async () => {
    const category = validSubscriptionCategory({
      slug: "search-123",
    });

    await expect(category.validate()).resolves.toBeUndefined();
  });

  it("accepts hyphen-separated words", async () => {
    const category = validSubscriptionCategory({
      slug: "service-provider",
    });

    await expect(category.validate()).resolves.toBeUndefined();
  });

  it("rejects spaces inside the slug", async () => {
    const category = validSubscriptionCategory({
      slug: "search plans",
    });

    await expectInvalid(category, "slug");
  });

  it("rejects underscores in the slug", async () => {
    const category = validSubscriptionCategory({
      slug: "search_plans",
    });

    await expectInvalid(category, "slug");
  });

  it("rejects special characters in the slug", async () => {
    const category = validSubscriptionCategory({
      slug: "search@plans",
    });

    await expectInvalid(category, "slug");
  });

  it("rejects slugs starting with a hyphen", async () => {
    const category = validSubscriptionCategory({
      slug: "-search",
    });

    await expectInvalid(category, "slug");
  });

  it("rejects slugs ending with a hyphen", async () => {
    const category = validSubscriptionCategory({
      slug: "search-",
    });

    await expectInvalid(category, "slug");
  });

  it("rejects consecutive hyphens", async () => {
    const category = validSubscriptionCategory({
      slug: "search--plans",
    });

    await expectInvalid(category, "slug");
  });

  it("rejects slugs longer than 100 characters", async () => {
    const category = validSubscriptionCategory({
      slug: "a".repeat(101),
    });

    await expectInvalid(category, "slug");
  });
});

describe("SubscriptionCategory Model - Description", () => {
  it("defaults description to null", () => {
    const category = validSubscriptionCategory({
      description: undefined,
    });

    expect(category.description).toBeNull();
  });

  it("allows description to be omitted", async () => {
    const category = validSubscriptionCategory();

    await expect(category.validate()).resolves.toBeUndefined();
  });

  it("accepts a localized description", async () => {
    const category = validSubscriptionCategory({
      description: new Map([
        ["en", "Subscription plans for search users."],
        ["ar", "باقات الاشتراك لمستخدمي البحث."],
      ]),
    });

    await category.validate();

    expect(category.description).toBeInstanceOf(Map);
    expect(category.description.get("en")).toBe(
      "Subscription plans for search users.",
    );
  });

  it("allows partial description translations", async () => {
    const category = validSubscriptionCategory({
      description: new Map([
        ["en", "Subscription plans."],
      ]),
    });

    await expect(category.validate()).resolves.toBeUndefined();
  });

  it("rejects unsupported description languages", async () => {
    const category = validSubscriptionCategory({
      description: new Map([
        ["xx", "Unsupported language."],
      ]),
    });

    await expectInvalid(category, "description");
  });

  it("rejects empty description translations", async () => {
    const category = validSubscriptionCategory({
      description: new Map([
        ["en", ""],
      ]),
    });

    await expectInvalid(category, "description");
  });

  it("rejects description translations shorter than 2 characters", async () => {
    const category = validSubscriptionCategory({
      description: new Map([
        ["en", "A"],
      ]),
    });

    await expectInvalid(category, "description");
  });

  it("rejects description translations longer than 500 characters", async () => {
    const category = validSubscriptionCategory({
      description: new Map([
        ["en", "A".repeat(501)],
      ]),
    });

    await expectInvalid(category, "description");
  });
});

describe("SubscriptionCategory Model - Activation", () => {
  it("defaults is_active to true", () => {
    const category = validSubscriptionCategory();

    expect(category.is_active).toBe(true);
  });

  it("accepts an active category", async () => {
    const category = validSubscriptionCategory({
      is_active: true,
    });

    await expect(category.validate()).resolves.toBeUndefined();
  });

  it("accepts an inactive category", async () => {
    const category = validSubscriptionCategory({
      is_active: false,
    });

    await expect(category.validate()).resolves.toBeUndefined();
  });

  it("allows a partial name for an inactive category", async () => {
    const category = validSubscriptionCategory({
      is_active: false,
      name: new Map([
        ["en", "Search Plans"],
      ]),
    });

    await expect(category.validate()).resolves.toBeUndefined();
  });

  it("allows a missing name for an inactive category", async () => {
    const category = validSubscriptionCategory({
      is_active: false,
      name: undefined,
    });

    await expect(category.validate()).resolves.toBeUndefined();
  });

  it("rejects unsupported is_active values", async () => {
    const category = validSubscriptionCategory({
      is_active: "maybe",
    });

    await expectInvalid(category, "is_active");
  });

  it("rejects reactivation with incomplete name translations", async () => {
    const category = validSubscriptionCategory({
      is_active: false,
      name: new Map([
        ["en", "Search Plans"],
      ]),
    });

    await category.validate();

    category.is_active = true;

    await expectInvalid(category, "name");
  });
});

describe("SubscriptionCategory Model - Sort Order", () => {
  it("defaults sort_order to 0", () => {
    const category = validSubscriptionCategory();

    expect(category.sort_order).toBe(0);
  });

  it("accepts zero as sort_order", async () => {
    const category = validSubscriptionCategory({
      sort_order: 0,
    });

    await expect(category.validate()).resolves.toBeUndefined();
  });

  it("accepts positive integer sort_order values", async () => {
    const category = validSubscriptionCategory({
      sort_order: 10,
    });

    await expect(category.validate()).resolves.toBeUndefined();
  });

  it("accepts Number.MAX_SAFE_INTEGER", async () => {
    const category = validSubscriptionCategory({
      sort_order: Number.MAX_SAFE_INTEGER,
    });

    await expect(category.validate()).resolves.toBeUndefined();
  });

  it("rejects negative sort_order values", async () => {
    const category = validSubscriptionCategory({
      sort_order: -1,
    });

    await expectInvalid(category, "sort_order");
  });

  it("rejects decimal sort_order values", async () => {
    const category = validSubscriptionCategory({
      sort_order: 1.5,
    });

    await expectInvalid(category, "sort_order");
  });

  it("rejects unsafe integer sort_order values", async () => {
    const category = validSubscriptionCategory({
      sort_order: Number.MAX_SAFE_INTEGER + 1,
    });

    await expectInvalid(category, "sort_order");
  });

  it("rejects null sort_order", async () => {
    const category = validSubscriptionCategory({
      sort_order: null,
    });

    await expectInvalid(category, "sort_order");
  });
});

describe("SubscriptionCategory Model - Strict Mode", () => {
  it("rejects unknown root fields", () => {
    expect(
      () =>
        new SubscriptionCategory({
          name: createCompleteName(),
          slug: "search",
          unknown_field: "unexpected",
        }),
    ).toThrow();
  });

  it("rejects unsupported keys inside name", async () => {
    const name = createCompleteName();
    name.set("unknown_field", "unexpected");

    const category = validSubscriptionCategory({ name });

    await expect(category.validate()).rejects.toThrow();
  });

  it("rejects unsupported keys inside description", async () => {
    const category = validSubscriptionCategory({
      description: {
        en: "Subscription plans.",
        unknown_field: "unexpected",
      },
    });

    await expect(category.validate()).rejects.toThrow();
  });

  it("uses strict throw mode", () => {
    expect(SubscriptionCategory.schema.options.strict).toBe("throw");
  });

  it("uses a Mongoose Map for localized name", () => {
    expect(
      SubscriptionCategory.schema.path("name").instance,
    ).toBe("Map");
  });

  it("uses a Mongoose Map for localized description", () => {
    expect(
      SubscriptionCategory.schema.path("description").instance,
    ).toBe("Map");
  });

  it("casts localized name objects into Maps", () => {
    const category = new SubscriptionCategory({
      name: {
        en: "Search Plans",
      },
      slug: "search",
    });

    expect(category.name).toBeInstanceOf(Map);
  });

  it("casts localized description objects into Maps", () => {
    const category = validSubscriptionCategory({
      description: {
        en: "Subscription plans.",
      },
    });

    expect(category.description).toBeInstanceOf(Map);
  });
});

describe("SubscriptionCategory Model - Localization Plugin", () => {
  it("registers the localized text plugin", () => {
    const operations = [
      "updateOne",
      "updateMany",
      "findOneAndUpdate",
      "findOneAndReplace",
      "replaceOne",
    ];

    for (const operation of operations) {
      expect(
        SubscriptionCategory.schema.s.hooks._pres.get(operation),
      ).toBeDefined();
    }
  });

  it("rejects direct updates to name", async () => {
    const query = SubscriptionCategory.updateOne(
      { _id: objectId() },
      {
        $set: {
          "name.en": "Updated Name",
        },
      },
    );

    await expect(query.exec()).rejects.toThrow(
      /cannot modify "name", "is_active", or "isActive"/,
    );
  });

  it("rejects direct updates to is_active", async () => {
    const query = SubscriptionCategory.updateOne(
      { _id: objectId() },
      {
        $set: {
          is_active: false,
        },
      },
    );

    await expect(query.exec()).rejects.toThrow(
      /cannot modify "name", "is_active", or "isActive"/,
    );
  });

  it("rejects direct updates to name using updateMany", async () => {
    const query = SubscriptionCategory.updateMany(
      {},
      {
        $set: {
          "name.en": "Updated Name",
        },
      },
    );

    await expect(query.exec()).rejects.toThrow(
      /cannot modify "name", "is_active", or "isActive"/,
    );
  });

  it("rejects direct updates to is_active using findOneAndUpdate", async () => {
    const query = SubscriptionCategory.findOneAndUpdate(
      { _id: objectId() },
      {
        $set: {
          is_active: false,
        },
      },
    );

    await expect(query.exec()).rejects.toThrow(
      /cannot modify "name", "is_active", or "isActive"/,
    );
  });

  it("rejects direct replacement of protected fields", async () => {
    const query = SubscriptionCategory.replaceOne(
      { _id: objectId() },
      {
        name: createCompleteName(),
        slug: "updated-search",
      },
    );

    await expect(query.exec()).rejects.toThrow(
      /cannot modify "name", "is_active", or "isActive"/,
    );
  });
});

describe("SubscriptionCategory Model - Schema Options", () => {
  it("enables timestamps", () => {
    expect(SubscriptionCategory.schema.options.timestamps).toBe(true);
  });

  it("disables versionKey", () => {
    expect(SubscriptionCategory.schema.options.versionKey).toBe(false);
  });

  it("uses the expected model name", () => {
    expect(SubscriptionCategory.modelName).toBe("SubscriptionCategory");
  });

  it("registers the model with Mongoose", () => {
    expect(SubscriptionCategory).toBe(
      mongoose.models.SubscriptionCategory,
    );
  });

  it("uses the 19 supported languages", () => {
    expect(SUPPORTED_LANGUAGES).toHaveLength(19);
  });
});

describe("SubscriptionCategory Model - Indexes", () => {
  it("defines a unique slug index", () => {
    const indexes = SubscriptionCategory.schema.indexes();

    expect(
      indexes.some(
        ([fields, options]) =>
          fields.slug === 1 && options.unique === true,
      ),
    ).toBe(true);
  });

  it("defines an active and sort order compound index", () => {
    const indexes = SubscriptionCategory.schema.indexes();

    expect(
      indexes.some(
        ([fields]) =>
          fields.is_active === 1 &&
          fields.sort_order === 1,
      ),
    ).toBe(true);
  });
});
