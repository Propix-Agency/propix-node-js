import mongoose from "mongoose";
import { describe, it, expect } from "vitest";

import ServiceCategory from "./serviceCategory.model.js";

import { SUPPORTED_LANGUAGES } from "../../../../shared/localization/localization.constants.js";

const createCompleteName = (overrides = {}) =>
  new Map(
    SUPPORTED_LANGUAGES.map((language) => [
      language,
      overrides[language] ??
        (language === "ar"
          ? "أعمال الكهرباء"
          : language === "en"
            ? "Electrical Work"
            : `Electrical Work ${language}`),
    ]),
  );

const createValidCategory = (overrides = {}) => ({
  name: createCompleteName(),
  slug: "electrical-work",
  ...overrides,
});

const validCategory = createValidCategory();

describe("ServiceCategory Model", () => {
  describe("Schema Validation", () => {
    it("should create a valid service category", async () => {
      const category = new ServiceCategory(validCategory);

      await expect(category.validate()).resolves.toBeUndefined();
    });

    it("should require a name", async () => {
      const category = new ServiceCategory({
        slug: validCategory.slug,
      });

      await expect(category.validate()).rejects.toThrow();
    });

    it("should require all 19 supported language translations", async () => {
      const category = new ServiceCategory({
        ...validCategory,
        name: new Map([
          ["ar", "أعمال الكهرباء"],
          ["en", "Electrical Work"],
        ]),
      });

      await expect(category.validate()).rejects.toThrow();
    });

    it("should reject a name with a missing supported language", async () => {
      const name = createCompleteName();

      name.delete("fr");

      const category = new ServiceCategory({
        ...validCategory,
        name,
      });

      await expect(category.validate()).rejects.toThrow();
    });

    it("should reject an empty localized name", async () => {
      const name = createCompleteName({
        ar: "",
      });

      const category = new ServiceCategory({
        ...validCategory,
        name,
      });

      await expect(category.validate()).rejects.toThrow();
    });

    it("should reject names shorter than two characters", async () => {
      const name = createCompleteName({
        ar: "أ",
        en: "A",
      });

      const category = new ServiceCategory({
        ...validCategory,
        name,
      });

      await expect(category.validate()).rejects.toThrow();
    });

    it("should reject names longer than 100 characters", async () => {
      const name = createCompleteName({
        ar: "أ".repeat(101),
        en: "A".repeat(101),
      });

      const category = new ServiceCategory({
        ...validCategory,
        name,
      });

      await expect(category.validate()).rejects.toThrow();
    });

    it("should accept names containing exactly 100 characters", async () => {
      const name = createCompleteName({
        ar: "أ".repeat(100),
        en: "A".repeat(100),
      });

      const category = new ServiceCategory({
        ...validCategory,
        name,
      });

      await expect(category.validate()).resolves.toBeUndefined();
    });

    it("should trim localized names", async () => {
      const name = createCompleteName({
        ar: "  أعمال الكهرباء  ",
        en: "  Electrical Work  ",
      });

      const category = new ServiceCategory({
        ...validCategory,
        name,
      });

      await category.validate();

      expect(category.name.get("ar")).toBe("أعمال الكهرباء");
      expect(category.name.get("en")).toBe("Electrical Work");
    });

    it("should reject names that become shorter than the minimum length after trimming", async () => {
      const name = createCompleteName({
        ar: " أ ",
        en: " A ",
      });

      const category = new ServiceCategory({
        ...validCategory,
        name,
      });

      await expect(category.validate()).rejects.toThrow();
    });

    it("should reject unsupported language keys", async () => {
      const name = createCompleteName();

      name.set("xx", "Unsupported Language");

      const category = new ServiceCategory({
        ...validCategory,
        name,
      });

      await expect(category.validate()).rejects.toThrow();
    });

    it("should require a slug", async () => {
      const category = new ServiceCategory({
        name: validCategory.name,
      });

      await expect(category.validate()).rejects.toThrow();
    });

    it("should reject a null slug", async () => {
      const category = new ServiceCategory({
        ...validCategory,
        slug: null,
      });

      await expect(category.validate()).rejects.toThrow();
    });

    it("should normalize slug to lowercase", async () => {
      const category = new ServiceCategory({
        ...validCategory,
        slug: "Electrical-Work",
      });

      await category.validate();

      expect(category.slug).toBe("electrical-work");
    });

    it("should trim slug", async () => {
      const category = new ServiceCategory({
        ...validCategory,
        slug: "  electrical-work  ",
      });

      await category.validate();

      expect(category.slug).toBe("electrical-work");
    });

    it("should reject invalid slug formats", async () => {
      const invalidSlugs = [
        "Electrical Work",
        "electrical_work",
        "-electrical",
        "electrical-",
        "electrical--work",
        "electrical.work",
        "electrical@work",
        "أعمال-الكهرباء",
      ];

      for (const slug of invalidSlugs) {
        const category = new ServiceCategory({
          ...validCategory,
          slug,
        });

        await expect(category.validate()).rejects.toThrow();
      }
    });

    it("should reject slugs longer than 100 characters", async () => {
      const category = new ServiceCategory({
        ...validCategory,
        slug: "a".repeat(101),
      });

      await expect(category.validate()).rejects.toThrow();
    });

    it("should accept a slug containing exactly 100 characters", async () => {
      const category = new ServiceCategory({
        ...validCategory,
        slug: "a".repeat(100),
      });

      await expect(category.validate()).resolves.toBeUndefined();
    });
  });

  describe("Inactive Category Localization", () => {
    it("should allow an inactive category with partial translations", async () => {
      const category = new ServiceCategory({
        slug: validCategory.slug,
        is_active: false,
        name: {
          ar: "أعمال الكهرباء",
          en: "Electrical Work",
        },
      });

      await expect(category.validate()).resolves.toBeUndefined();
    });

    it("should allow an inactive category without a name", async () => {
      const category = new ServiceCategory({
        slug: validCategory.slug,
        is_active: false,
      });

      await expect(category.validate()).resolves.toBeUndefined();
    });

    it("should reject unsupported languages in an inactive category", async () => {
      const category = new ServiceCategory({
        slug: validCategory.slug,
        is_active: false,
        name: {
          ar: "أعمال الكهرباء",
          xx: "Unsupported Language",
        },
      });

      await expect(category.validate()).rejects.toThrow();
    });

    it("should reject empty translations in an inactive category", async () => {
      const category = new ServiceCategory({
        slug: validCategory.slug,
        is_active: false,
        name: {
          ar: "",
        },
      });

      await expect(category.validate()).rejects.toThrow();
    });

    it("should reject activating a category with incomplete translations", async () => {
      const category = new ServiceCategory({
        slug: validCategory.slug,
        is_active: false,
        name: {
          ar: "أعمال الكهرباء",
          en: "Electrical Work",
        },
      });

      category.is_active = true;

      await expect(category.validate()).rejects.toThrow();
    });
  });

  describe("Description Validation", () => {
    it("should allow an optional localized description", async () => {
      const category = new ServiceCategory({
        ...validCategory,
        description: {
          ar: "خدمات التمديدات الكهربائية والصيانة",
          en: "Electrical installation and maintenance services",
        },
      });

      await expect(category.validate()).resolves.toBeUndefined();
    });

    it("should allow an Arabic-only description", async () => {
      const category = new ServiceCategory({
        ...validCategory,
        description: {
          ar: "خدمات التمديدات الكهربائية",
        },
      });

      await expect(category.validate()).resolves.toBeUndefined();
    });

    it("should allow an English-only description", async () => {
      const category = new ServiceCategory({
        ...validCategory,
        description: {
          en: "Electrical installation services",
        },
      });

      await expect(category.validate()).resolves.toBeUndefined();
    });

    it("should default description to null", () => {
      const category = new ServiceCategory(validCategory);

      expect(category.description).toBeNull();
    });

    it("should allow an explicitly null description", async () => {
      const category = new ServiceCategory({
        ...validCategory,
        description: null,
      });

      await expect(category.validate()).resolves.toBeUndefined();
    });

    it("should trim localized descriptions", async () => {
      const category = new ServiceCategory({
        ...validCategory,
        description: {
          ar: "  وصف الخدمات  ",
          en: "  Service description  ",
        },
      });

      await category.validate();

      expect(category.description.get("ar")).toBe("وصف الخدمات");
      expect(category.description.get("en")).toBe("Service description");
    });

    it("should reject empty localized descriptions", async () => {
      const category = new ServiceCategory({
        ...validCategory,
        description: {
          ar: "",
        },
      });

      await expect(category.validate()).rejects.toThrow();
    });

    it("should reject null localized description values", async () => {
      const category = new ServiceCategory({
        ...validCategory,
        description: {
          ar: null,
        },
      });

      await expect(category.validate()).rejects.toThrow();
    });

    it("should reject unsupported description languages", async () => {
      const category = new ServiceCategory({
        ...validCategory,
        description: {
          xx: "Unsupported Language",
        },
      });

      await expect(category.validate()).rejects.toThrow();
    });

    it("should reject descriptions longer than 500 characters", async () => {
      const category = new ServiceCategory({
        ...validCategory,
        description: {
          ar: "أ".repeat(501),
        },
      });

      await expect(category.validate()).rejects.toThrow();
    });

    it("should accept descriptions containing exactly 500 characters", async () => {
      const category = new ServiceCategory({
        ...validCategory,
        description: {
          ar: "أ".repeat(500),
          en: "A".repeat(500),
        },
      });

      await expect(category.validate()).resolves.toBeUndefined();
    });
  });

  describe("Active Status", () => {
    it("should default is_active to true", () => {
      const category = new ServiceCategory(validCategory);

      expect(category.is_active).toBe(true);
    });

    it("should allow disabling a category", async () => {
      const category = new ServiceCategory({
        ...validCategory,
        is_active: false,
      });

      await category.validate();

      expect(category.is_active).toBe(false);
    });

    it("should allow explicitly enabling a category", async () => {
      const category = new ServiceCategory({
        ...validCategory,
        is_active: true,
      });

      await category.validate();

      expect(category.is_active).toBe(true);
    });

    it("should reject null is_active", async () => {
      const category = new ServiceCategory({
        ...validCategory,
        is_active: null,
      });

      await expect(category.validate()).rejects.toThrow();
    });

    it("should reject invalid is_active values", async () => {
      const category = new ServiceCategory({
        ...validCategory,
        is_active: "invalid",
      });

      await expect(category.validate()).rejects.toThrow();
    });
  });

  describe("Sort Order", () => {
    it("should default sort_order to zero", () => {
      const category = new ServiceCategory(validCategory);

      expect(category.sort_order).toBe(0);
    });

    it("should allow a valid positive sort_order", async () => {
      const category = new ServiceCategory({
        ...validCategory,
        sort_order: 10,
      });

      await category.validate();

      expect(category.sort_order).toBe(10);
    });

    it("should allow zero as sort_order", async () => {
      const category = new ServiceCategory({
        ...validCategory,
        sort_order: 0,
      });

      await expect(category.validate()).resolves.toBeUndefined();
    });

    it("should reject negative sort_order values", async () => {
      const category = new ServiceCategory({
        ...validCategory,
        sort_order: -1,
      });

      await expect(category.validate()).rejects.toThrow();
    });

    it("should reject non-integer sort_order values", async () => {
      const category = new ServiceCategory({
        ...validCategory,
        sort_order: 1.5,
      });

      await expect(category.validate()).rejects.toThrow();
    });

    it("should reject unsafe integer sort_order values", async () => {
      const category = new ServiceCategory({
        ...validCategory,
        sort_order: Number.MAX_SAFE_INTEGER + 1,
      });

      await expect(category.validate()).rejects.toThrow();
    });

    it("should reject null sort_order", async () => {
      const category = new ServiceCategory({
        ...validCategory,
        sort_order: null,
      });

      await expect(category.validate()).rejects.toThrow();
    });

    it("should reject non-numeric sort_order values", async () => {
      const category = new ServiceCategory({
        ...validCategory,
        sort_order: "invalid",
      });

      await expect(category.validate()).rejects.toThrow();
    });

    it("should accept Number.MAX_SAFE_INTEGER as sort_order", async () => {
      const category = new ServiceCategory({
        ...validCategory,
        sort_order: Number.MAX_SAFE_INTEGER,
      });

      await expect(category.validate()).resolves.toBeUndefined();
    });
  });

  describe("Strict Mode", () => {
    it("should reject unknown root fields", () => {
      expect(
        () =>
          new ServiceCategory({
            ...validCategory,
            unknown_field: "unexpected",
          }),
      ).toThrow();
    });

    it("should reject unsupported keys inside name", async () => {
      const name = createCompleteName();

      name.set("unknown_field", "unexpected");

      const category = new ServiceCategory({
        ...validCategory,
        name,
      });

      await expect(category.validate()).rejects.toThrow();
    });

    it("should reject unsupported keys inside description", async () => {
      const category = new ServiceCategory({
        ...validCategory,
        description: {
          ar: "وصف الخدمات",
          unknown_field: "unexpected",
        },
      });

      await expect(category.validate()).rejects.toThrow();
    });

    it("should use strict throw mode", () => {
      expect(ServiceCategory.schema.options.strict).toBe("throw");
    });

    it("should use a Mongoose Map for localized name", () => {
      const namePath = ServiceCategory.schema.path("name");

      expect(namePath.instance).toBe("Map");
    });

    it("should use a Mongoose Map for localized description", () => {
      const descriptionPath = ServiceCategory.schema.path("description");

      expect(descriptionPath.instance).toBe("Map");
    });

    it("should cast localized name objects into Maps", () => {
      const category = new ServiceCategory({
        ...validCategory,
        name: {
          ar: "أعمال الكهرباء",
          en: "Electrical Work",
        },
      });

      expect(category.name).toBeInstanceOf(Map);
    });

    it("should cast localized description objects into Maps", () => {
      const category = new ServiceCategory({
        ...validCategory,
        description: {
          ar: "وصف الخدمات",
        },
      });

      expect(category.description).toBeInstanceOf(Map);
    });
  });

  describe("Localization Plugin", () => {
    it("should register the localized text plugin", () => {
      expect(
        ServiceCategory.schema.s.hooks._pres.get("updateOne"),
      ).toBeDefined();

      expect(
        ServiceCategory.schema.s.hooks._pres.get("updateMany"),
      ).toBeDefined();
    });

    it("should reject direct updates to name", async () => {
      const query = ServiceCategory.updateOne(
        { _id: new mongoose.Types.ObjectId() },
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

    it("should reject direct updates to is_active", async () => {
      const query = ServiceCategory.updateOne(
        { _id: new mongoose.Types.ObjectId() },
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
  });

  describe("Schema Options", () => {
    it("should enable timestamps", () => {
      expect(ServiceCategory.schema.options.timestamps).toBe(true);
    });

    it("should disable versionKey", () => {
      expect(ServiceCategory.schema.options.versionKey).toBe(false);
    });

    it("should use the ServiceCategory model name", () => {
      expect(ServiceCategory.modelName).toBe("ServiceCategory");
    });

    it("should use the expected collection model", () => {
      expect(ServiceCategory).toBe(mongoose.models.ServiceCategory);
    });

    it("should use the 19 supported languages", () => {
      expect(SUPPORTED_LANGUAGES).toHaveLength(19);
    });
  });

  describe("Indexes", () => {
    it("should define a unique slug index", () => {
      const indexes = ServiceCategory.schema.indexes();

      expect(
        indexes.some(
          ([fields, options]) => fields.slug === 1 && options.unique === true,
        ),
      ).toBe(true);
    });

    it("should define an active and sort order index", () => {
      const indexes = ServiceCategory.schema.indexes();

      expect(
        indexes.some(
          ([fields]) => fields.is_active === 1 && fields.sort_order === 1,
        ),
      ).toBe(true);
    });
  });
});
