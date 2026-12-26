
import mongoose from "mongoose";
import { describe, it, expect } from "vitest";

import CouponCategory from "./couponCategory.model.js";
import { SUPPORTED_LANGUAGES } from "../shared/localization/localization.constants.js";

const validName = () =>
  Object.fromEntries(
    SUPPORTED_LANGUAGES.map((language) => [
      language,
      `Coupon category ${language}`,
    ]),
  );

const validCategory = (overrides = {}) =>
  new CouponCategory({
    name: validName(),
    slug: "subscription-offers",
    ...overrides,
  });

const expectValidationError = async (document) => {
  await expect(document.validate()).rejects.toBeInstanceOf(
    mongoose.Error.ValidationError,
  );
};

describe("CouponCategory Model", () => {
  describe("Schema Validation", () => {
    it("should create a valid coupon category", async () => {
      const category = validCategory();

      await expect(category.validate()).resolves.toBeUndefined();
    });

    it("should require name when the category is active", async () => {
      const category = new CouponCategory({
        slug: "subscription-offers",
      });

      await expectValidationError(category);
    });

    it("should require slug", async () => {
      const category = validCategory({ slug: undefined });

      await expectValidationError(category);
    });

    it("should accept an inactive category without name translations", async () => {
      const category = new CouponCategory({
        slug: "inactive-category",
        is_active: false,
      });

      await expect(category.validate()).resolves.toBeUndefined();
    });

    it("should require all supported language translations for active categories", async () => {
      const name = validName();
      delete name[SUPPORTED_LANGUAGES[0]];

      const category = validCategory({ name });

      await expectValidationError(category);
    });

    it("should reject unsupported languages in name", async () => {
      const name = validName();
      name.unsupported = "Unsupported language";

      const category = validCategory({ name });

      await expectValidationError(category);
    });

    it("should reject empty name translations", async () => {
      const name = validName();
      name[SUPPORTED_LANGUAGES[0]] = "";

      const category = validCategory({ name });

      await expectValidationError(category);
    });

    it("should reject name translations shorter than the minimum length", async () => {
      const name = validName();
      name[SUPPORTED_LANGUAGES[0]] = "A";

      const category = validCategory({ name });

      await expectValidationError(category);
    });

    it("should reject name translations longer than 100 characters", async () => {
      const name = validName();
      name[SUPPORTED_LANGUAGES[0]] = "A".repeat(101);

      const category = validCategory({ name });

      await expectValidationError(category);
    });

    it("should accept an optional description with partial translations", async () => {
      const category = validCategory({
        description: {
          en: "Offers for subscriptions",
        },
      });

      await expect(category.validate()).resolves.toBeUndefined();
    });

    it("should allow description to be omitted", async () => {
      const category = validCategory();

      await expect(category.validate()).resolves.toBeUndefined();
    });

    it("should reject unsupported languages in description", async () => {
      const category = validCategory({
        description: {
          unsupported: "Invalid description",
        },
      });

      await expectValidationError(category);
    });

    it("should reject description translations shorter than 2 characters", async () => {
      const category = validCategory({
        description: {
          en: "A",
        },
      });

      await expectValidationError(category);
    });

    it("should reject description translations longer than 500 characters", async () => {
      const category = validCategory({
        description: {
          en: "A".repeat(501),
        },
      });

      await expectValidationError(category);
    });
  });

  describe("Slug", () => {
    it("should trim and lowercase the slug", async () => {
      const category = validCategory({
        slug: "  SUBSCRIPTION-OFFERS  ",
      });

      await category.validate();

      expect(category.slug).toBe("subscription-offers");
    });

    it.each([
      "Subscription Offers",
      "subscription_offers",
      "subscription--offers",
      "-subscription",
      "subscription-",
      "subscription.offers",
    ])("should reject invalid slug: %s", async (slug) => {
      const category = validCategory({ slug });

      await expectValidationError(category);
    });

    it("should reject slugs longer than 100 characters", async () => {
      const category = validCategory({
        slug: "a".repeat(101),
      });

      await expectValidationError(category);
    });
  });

  describe("is_active", () => {
    it("should default is_active to true", () => {
      const category = validCategory();

      expect(category.is_active).toBe(true);
    });

    it("should accept false", async () => {
      const category = validCategory({
        is_active: false,
      });

      await expect(category.validate()).resolves.toBeUndefined();
      expect(category.is_active).toBe(false);
    });

    it("should reject non-boolean values", async () => {
      const category = validCategory({
        is_active: "active",
      });

      await expectValidationError(category);
    });
  });

  describe("sort_order", () => {
    it("should default sort_order to zero", () => {
      const category = validCategory();

      expect(category.sort_order).toBe(0);
    });

    it("should accept a non-negative integer", async () => {
      const category = validCategory({
        sort_order: 5,
      });

      await expect(category.validate()).resolves.toBeUndefined();
    });

    it("should reject negative values", async () => {
      const category = validCategory({
        sort_order: -1,
      });

      await expectValidationError(category);
    });

    it("should reject decimal values", async () => {
      const category = validCategory({
        sort_order: 1.5,
      });

      await expectValidationError(category);
    });

    it("should reject unsafe integers", async () => {
      const category = validCategory({
        sort_order: Number.MAX_SAFE_INTEGER + 1,
      });

      await expectValidationError(category);
    });
  });

  describe("Schema Configuration", () => {
    it("should enable timestamps", () => {
      expect(CouponCategory.schema.options.timestamps).toBe(true);
    });

    it("should disable versionKey", () => {
      expect(CouponCategory.schema.options.versionKey).toBe(false);
    });

    it("should use strict throw mode", () => {
      expect(CouponCategory.schema.options.strict).toBe("throw");
    });

    it("should reject unknown fields", async () => {
      expect(
        () =>
          new CouponCategory({
            ...{
              name: validName(),
              slug: "subscription-offers",
            },
            unknownField: "unexpected",
          }),
      ).toThrow(mongoose.Error.StrictModeError);
    });

    it("should use Map for localized name and description", () => {
      expect(CouponCategory.schema.path("name").instance).toBe("Map");
      expect(CouponCategory.schema.path("description").instance).toBe(
        "Map",
      );
    });
  });

  describe("Indexes", () => {
    it("should define a unique slug index", () => {
      const indexes = CouponCategory.schema.indexes();

      expect(
        indexes.some(
          ([fields, options]) =>
            fields.slug === 1 && options.unique === true,
        ),
      ).toBe(true);
    });

    it("should define the active and sort order index", () => {
      const indexes = CouponCategory.schema.indexes();

      expect(
        indexes.some(
          ([fields]) =>
            fields.is_active === 1 && fields.sort_order === 1,
        ),
      ).toBe(true);
    });
  });

  describe("Localized Field Protection", () => {
    it.each([
      ["updateOne", () => CouponCategory.updateOne(
        {},
        { $set: { is_active: false } },
      )],
      ["updateMany", () => CouponCategory.updateMany(
        {},
        { $set: { "name.en": "Updated name" } },
      )],
      ["findOneAndUpdate", () => CouponCategory.findOneAndUpdate(
        {},
        { $set: { name: validName() } },
      )],
      ["findOneAndReplace", () => CouponCategory.findOneAndReplace(
        {},
        { name: validName(), slug: "replacement" },
      )],
      ["replaceOne", () => CouponCategory.replaceOne(
        {},
        { name: validName(), slug: "replacement" },
      )],
    ])("should block direct %s updates to protected fields", async (_, queryFactory) => {
      await expect(queryFactory().exec()).rejects.toThrow(
        /cannot modify "name", "is_active", or "isActive"/,
      );
    });

it("should block update pipelines", async () => {
  const query = CouponCategory.updateOne(
    {},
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
  );

  await expect(query.exec()).rejects.toThrow(
    /cannot modify "name", "is_active", or "isActive"/,
  );
});

    it("should block updates that rename another field to a protected field", async () => {
      const query = CouponCategory.updateOne(
        {},
        {
          $rename: {
            status: "is_active",
          },
        },
      );

      await expect(query.exec()).rejects.toThrow(
        /cannot modify "name", "is_active", or "isActive"/,
      );
    });
  });
});
