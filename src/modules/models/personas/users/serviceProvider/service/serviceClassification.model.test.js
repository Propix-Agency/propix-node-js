
import mongoose from "mongoose";
import { describe, it, expect } from "vitest";

import ServiceClassification from "./serviceClassification.model.js";

import {
  SUPPORTED_LANGUAGES,
} from "../../../../shared/localization/localization.constants.js";

const createCompleteName = (overrides = {}) =>
  new Map(
    SUPPORTED_LANGUAGES.map((language) => [
      language,
      overrides[language] ??
        (language === "ar"
          ? "التمديدات الكهربائية"
          : language === "en"
            ? "Electrical Installation"
            : `Electrical Installation ${language}`),
    ]),
  );

const createValidClassification = (overrides = {}) => ({
  category_id: new mongoose.Types.ObjectId(),
  name: createCompleteName(),
  slug: "electrical-installation",
  ...overrides,
});

const validClassification = createValidClassification();

describe("ServiceClassification Model", () => {
  describe("Schema Validation", () => {
    it("should create a valid service classification", async () => {
      const classification = new ServiceClassification(
        validClassification,
      );

      await expect(
        classification.validate(),
      ).resolves.toBeUndefined();
    });

    it("should require category_id", async () => {
      const classification = new ServiceClassification({
        name: validClassification.name,
        slug: validClassification.slug,
      });

      await expect(classification.validate()).rejects.toThrow();
    });

    it("should reject null category_id", async () => {
      const classification = new ServiceClassification({
        ...validClassification,
        category_id: null,
      });

      await expect(classification.validate()).rejects.toThrow();
    });

    it("should cast a valid category_id string to ObjectId", () => {
      const categoryId = new mongoose.Types.ObjectId().toString();

      const classification = new ServiceClassification({
        ...validClassification,
        category_id: categoryId,
      });

      expect(classification.category_id).toBeInstanceOf(
        mongoose.Types.ObjectId,
      );
    });

    it("should reject an invalid category_id", async () => {
      const classification = new ServiceClassification({
        ...validClassification,
        category_id: "invalid-id",
      });

      await expect(classification.validate()).rejects.toThrow();
    });

    it("should define category_id reference correctly", () => {
      const path = ServiceClassification.schema.path("category_id");

      expect(path.options.ref).toBe("ServiceCategory");
    });

    it("should make category_id immutable", () => {
      const path = ServiceClassification.schema.path("category_id");

      expect(path.options.immutable).toBe(true);
    });

    it("should require name", async () => {
      const classification = new ServiceClassification({
        category_id: validClassification.category_id,
        slug: validClassification.slug,
      });

      await expect(classification.validate()).rejects.toThrow();
    });

    it("should require all 19 supported language translations", async () => {
      const classification = new ServiceClassification({
        ...validClassification,
        name: {
          ar: "التمديدات الكهربائية",
          en: "Electrical Installation",
        },
      });

      await expect(classification.validate()).rejects.toThrow();
    });

    it("should reject a name with a missing supported language", async () => {
      const name = createCompleteName();

      name.delete("fr");

      const classification = new ServiceClassification({
        ...validClassification,
        name,
      });

      await expect(classification.validate()).rejects.toThrow();
    });
  });

  describe("Localized Name Validation", () => {
    it("should reject an empty localized name", async () => {
      const classification = new ServiceClassification({
        ...validClassification,
        name: createCompleteName({
          ar: "",
        }),
      });

      await expect(classification.validate()).rejects.toThrow();
    });

    it("should reject names shorter than two characters after trimming", async () => {
      const classification = new ServiceClassification({
        ...validClassification,
        name: createCompleteName({
          ar: "  أ  ",
          en: "E",
        }),
      });

      await expect(classification.validate()).rejects.toThrow();
    });

    it("should accept names with exactly two characters", async () => {
      const classification = new ServiceClassification({
        ...validClassification,
        name: createCompleteName({
          ar: "أب",
          en: "AB",
        }),
      });

      await expect(
        classification.validate(),
      ).resolves.toBeUndefined();
    });

    it("should trim localized names", async () => {
      const classification = new ServiceClassification({
        ...validClassification,
        name: createCompleteName({
          ar: "  التمديدات الكهربائية  ",
          en: "  Electrical Installation  ",
        }),
      });

      await classification.validate();

      expect(classification.name.get("ar")).toBe(
        "التمديدات الكهربائية",
      );

      expect(classification.name.get("en")).toBe(
        "Electrical Installation",
      );
    });

    it("should reject names exceeding 100 characters", async () => {
      const classification = new ServiceClassification({
        ...validClassification,
        name: createCompleteName({
          ar: "أ".repeat(101),
          en: "A".repeat(101),
        }),
      });

      await expect(classification.validate()).rejects.toThrow();
    });

    it("should accept names containing exactly 100 characters", async () => {
      const classification = new ServiceClassification({
        ...validClassification,
        name: createCompleteName({
          ar: "أ".repeat(100),
          en: "A".repeat(100),
        }),
      });

      await expect(
        classification.validate(),
      ).resolves.toBeUndefined();
    });

    it("should reject unsupported localized name languages", async () => {
      const name = createCompleteName();

      name.set("xx", "Unsupported Language");

      const classification = new ServiceClassification({
        ...validClassification,
        name,
      });

      await expect(classification.validate()).rejects.toThrow();
    });
  });

  describe("Inactive Classification Localization", () => {
    it("should allow an inactive classification with partial translations", async () => {
      const classification = new ServiceClassification({
        category_id: validClassification.category_id,
        slug: validClassification.slug,
        is_active: false,
        name: {
          ar: "التمديدات الكهربائية",
          en: "Electrical Installation",
        },
      });

      await expect(
        classification.validate(),
      ).resolves.toBeUndefined();
    });

    it("should allow an inactive classification without a name", async () => {
      const classification = new ServiceClassification({
        category_id: validClassification.category_id,
        slug: validClassification.slug,
        is_active: false,
      });

      await expect(
        classification.validate(),
      ).resolves.toBeUndefined();
    });

    it("should reject unsupported languages in an inactive classification", async () => {
      const classification = new ServiceClassification({
        category_id: validClassification.category_id,
        slug: validClassification.slug,
        is_active: false,
        name: {
          ar: "التمديدات الكهربائية",
          xx: "Unsupported Language",
        },
      });

      await expect(classification.validate()).rejects.toThrow();
    });

    it("should reject empty translations in an inactive classification", async () => {
      const classification = new ServiceClassification({
        category_id: validClassification.category_id,
        slug: validClassification.slug,
        is_active: false,
        name: {
          ar: "",
        },
      });

      await expect(classification.validate()).rejects.toThrow();
    });

    it("should reject activating a classification with incomplete translations", async () => {
      const classification = new ServiceClassification({
        category_id: validClassification.category_id,
        slug: validClassification.slug,
        is_active: false,
        name: {
          ar: "التمديدات الكهربائية",
          en: "Electrical Installation",
        },
      });

      classification.is_active = true;

      await expect(classification.validate()).rejects.toThrow();
    });
  });

  describe("Slug Validation", () => {
    it("should require a slug", async () => {
      const classification = new ServiceClassification({
        category_id: validClassification.category_id,
        name: validClassification.name,
      });

      await expect(classification.validate()).rejects.toThrow();
    });

    it("should reject null slug", async () => {
      const classification = new ServiceClassification({
        ...validClassification,
        slug: null,
      });

      await expect(classification.validate()).rejects.toThrow();
    });

    it("should normalize slug to lowercase", async () => {
      const classification = new ServiceClassification({
        ...validClassification,
        slug: "Electrical-Installation",
      });

      await classification.validate();

      expect(classification.slug).toBe("electrical-installation");
    });

    it("should trim slug", async () => {
      const classification = new ServiceClassification({
        ...validClassification,
        slug: "  electrical-installation  ",
      });

      await classification.validate();

      expect(classification.slug).toBe("electrical-installation");
    });

    it("should accept numeric characters in slug", async () => {
      const classification = new ServiceClassification({
        ...validClassification,
        slug: "electrical-installation-123",
      });

      await expect(
        classification.validate(),
      ).resolves.toBeUndefined();
    });

    it("should reject invalid slug formats", async () => {
      const invalidSlugs = [
        "Electrical Installation",
        "electrical_installation",
        "-electrical",
        "electrical-",
        "electrical--installation",
        "electrical.installation",
        "electrical@installation",
        "électrical-installation",
      ];

      for (const slug of invalidSlugs) {
        const classification = new ServiceClassification({
          ...validClassification,
          slug,
        });

        await expect(classification.validate()).rejects.toThrow();
      }
    });

    it("should accept a slug with exactly 100 characters", async () => {
      const classification = new ServiceClassification({
        ...validClassification,
        slug: "a".repeat(100),
      });

      await expect(
        classification.validate(),
      ).resolves.toBeUndefined();
    });

    it("should reject a slug exceeding 100 characters", async () => {
      const classification = new ServiceClassification({
        ...validClassification,
        slug: "a".repeat(101),
      });

      await expect(classification.validate()).rejects.toThrow();
    });
  });

  describe("Localized Description Validation", () => {
    it("should allow an optional localized description", async () => {
      const classification = new ServiceClassification({
        ...validClassification,
        description: {
          ar: "تركيب وتمديد الأسلاك الكهربائية",
          en: "Installation and wiring of electrical systems",
        },
      });

      await expect(
        classification.validate(),
      ).resolves.toBeUndefined();
    });

    it("should default description to null", () => {
      const classification = new ServiceClassification(
        validClassification,
      );

      expect(classification.description).toBeNull();
    });

    it("should allow an Arabic-only description", async () => {
      const classification = new ServiceClassification({
        ...validClassification,
        description: {
          ar: "تركيب وتمديد الأسلاك الكهربائية",
        },
      });

      await expect(
        classification.validate(),
      ).resolves.toBeUndefined();
    });

    it("should allow an English-only description", async () => {
      const classification = new ServiceClassification({
        ...validClassification,
        description: {
          en: "Electrical installation services",
        },
      });

      await expect(
        classification.validate(),
      ).resolves.toBeUndefined();
    });

    it("should allow a null description", async () => {
      const classification = new ServiceClassification({
        ...validClassification,
        description: null,
      });

      await expect(
        classification.validate(),
      ).resolves.toBeUndefined();
    });

    it("should trim localized descriptions", async () => {
      const classification = new ServiceClassification({
        ...validClassification,
        description: {
          ar: "  وصف الخدمة  ",
          en: "  Service description  ",
        },
      });

      await classification.validate();

      expect(classification.description.get("ar")).toBe(
        "وصف الخدمة",
      );

      expect(classification.description.get("en")).toBe(
        "Service description",
      );
    });

    it("should reject empty localized descriptions", async () => {
      const classification = new ServiceClassification({
        ...validClassification,
        description: {
          ar: "",
        },
      });

      await expect(classification.validate()).rejects.toThrow();
    });

    it("should reject null localized description values", async () => {
      const classification = new ServiceClassification({
        ...validClassification,
        description: {
          ar: null,
        },
      });

      await expect(classification.validate()).rejects.toThrow();
    });

    it("should accept descriptions with exactly 500 characters", async () => {
      const classification = new ServiceClassification({
        ...validClassification,
        description: {
          ar: "أ".repeat(500),
          en: "A".repeat(500),
        },
      });

      await expect(
        classification.validate(),
      ).resolves.toBeUndefined();
    });

    it("should reject descriptions exceeding 500 characters", async () => {
      const classification = new ServiceClassification({
        ...validClassification,
        description: {
          ar: "أ".repeat(501),
          en: "A".repeat(501),
        },
      });

      await expect(classification.validate()).rejects.toThrow();
    });

    it("should reject unsupported description languages", async () => {
      const classification = new ServiceClassification({
        ...validClassification,
        description: {
          fr: "Description du service",
          xx: "Unsupported Language",
        },
      });

      await expect(classification.validate()).rejects.toThrow();
    });
  });

  describe("Active Status Validation", () => {
    it("should default is_active to true", () => {
      const classification = new ServiceClassification(
        validClassification,
      );

      expect(classification.is_active).toBe(true);
    });

    it("should allow an active classification", async () => {
      const classification = new ServiceClassification({
        ...validClassification,
        is_active: true,
      });

      await classification.validate();

      expect(classification.is_active).toBe(true);
    });

    it("should allow disabling a classification", async () => {
      const classification = new ServiceClassification({
        ...validClassification,
        is_active: false,
      });

      await classification.validate();

      expect(classification.is_active).toBe(false);
    });

    it("should reject null is_active", async () => {
      const classification = new ServiceClassification({
        ...validClassification,
        is_active: null,
      });

      await expect(classification.validate()).rejects.toThrow();
    });

    it("should reject invalid is_active values", async () => {
      const classification = new ServiceClassification({
        ...validClassification,
        is_active: "invalid",
      });

      await expect(classification.validate()).rejects.toThrow();
    });
  });

  describe("Sort Order Validation", () => {
    it("should default sort_order to zero", () => {
      const classification = new ServiceClassification(
        validClassification,
      );

      expect(classification.sort_order).toBe(0);
    });

    it("should accept zero sort_order", async () => {
      const classification = new ServiceClassification({
        ...validClassification,
        sort_order: 0,
      });

      await expect(
        classification.validate(),
      ).resolves.toBeUndefined();
    });

    it("should accept positive integer sort_order", async () => {
      const classification = new ServiceClassification({
        ...validClassification,
        sort_order: 10,
      });

      await expect(
        classification.validate(),
      ).resolves.toBeUndefined();
    });

    it("should reject negative sort_order values", async () => {
      const classification = new ServiceClassification({
        ...validClassification,
        sort_order: -1,
      });

      await expect(classification.validate()).rejects.toThrow();
    });

    it("should reject decimal sort_order values", async () => {
      const classification = new ServiceClassification({
        ...validClassification,
        sort_order: 1.5,
      });

      await expect(classification.validate()).rejects.toThrow();
    });

    it("should reject unsafe integer sort_order values", async () => {
      const classification = new ServiceClassification({
        ...validClassification,
        sort_order: Number.MAX_SAFE_INTEGER + 1,
      });

      await expect(classification.validate()).rejects.toThrow();
    });

    it("should accept Number.MAX_SAFE_INTEGER", async () => {
      const classification = new ServiceClassification({
        ...validClassification,
        sort_order: Number.MAX_SAFE_INTEGER,
      });

      await expect(
        classification.validate(),
      ).resolves.toBeUndefined();
    });

    it("should reject null sort_order", async () => {
      const classification = new ServiceClassification({
        ...validClassification,
        sort_order: null,
      });

      await expect(classification.validate()).rejects.toThrow();
    });

    it("should reject non-numeric sort_order values", async () => {
      const classification = new ServiceClassification({
        ...validClassification,
        sort_order: "invalid",
      });

      await expect(classification.validate()).rejects.toThrow();
    });
  });

  describe("Strict Mode Validation", () => {
    it("should reject unknown root fields", () => {
      expect(
        () =>
          new ServiceClassification({
            ...validClassification,
            unknown_field: "unexpected",
          }),
      ).toThrow();
    });

    it("should reject unsupported keys inside name", async () => {
      const name = createCompleteName();

      name.set("unknown_field", "unexpected");

      const classification = new ServiceClassification({
        ...validClassification,
        name,
      });

      await expect(classification.validate()).rejects.toThrow();
    });

    it("should reject unsupported keys inside description", async () => {
      const classification = new ServiceClassification({
        ...validClassification,
        description: {
          ar: "وصف الخدمة",
          unknown_field: "unexpected",
        },
      });

      await expect(classification.validate()).rejects.toThrow();
    });

    it("should use strict throw mode", () => {
      expect(ServiceClassification.schema.options.strict).toBe("throw");
    });

    it("should use a Mongoose Map for localized name", () => {
      expect(
        ServiceClassification.schema.path("name").instance,
      ).toBe("Map");
    });

    it("should use a Mongoose Map for localized description", () => {
      expect(
        ServiceClassification.schema.path("description").instance,
      ).toBe("Map");
    });

    it("should cast localized name objects into Maps", () => {
      const classification = new ServiceClassification({
        ...validClassification,
        name: {
          ar: "التمديدات الكهربائية",
          en: "Electrical Installation",
        },
      });

      expect(classification.name).toBeInstanceOf(Map);
    });

    it("should cast localized description objects into Maps", () => {
      const classification = new ServiceClassification({
        ...validClassification,
        description: {
          ar: "وصف الخدمة",
        },
      });

      expect(classification.description).toBeInstanceOf(Map);
    });
  });

  describe("Localization Plugin", () => {
    it("should register the localized text plugin", () => {
      expect(
        ServiceClassification.schema.s.hooks._pres.get("updateOne"),
      ).toBeDefined();

      expect(
        ServiceClassification.schema.s.hooks._pres.get("updateMany"),
      ).toBeDefined();
    });

    it("should reject direct updates to name", async () => {
      const query = ServiceClassification.updateOne(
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
      const query = ServiceClassification.updateOne(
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
      expect(ServiceClassification.schema.options.timestamps).toBe(true);
    });

    it("should disable versionKey", () => {
      expect(ServiceClassification.schema.options.versionKey).toBe(false);
    });

    it("should use strict throw mode", () => {
      expect(ServiceClassification.schema.options.strict).toBe("throw");
    });

    it("should use the ServiceClassification model name", () => {
      expect(ServiceClassification.modelName).toBe(
        "ServiceClassification",
      );
    });
  });

  describe("Indexes", () => {
    it("should define a unique category and slug index", () => {
      const indexes = ServiceClassification.schema.indexes();

      expect(
        indexes.some(
          ([fields, options]) =>
            fields.category_id === 1 &&
            fields.slug === 1 &&
            options.unique === true,
        ),
      ).toBe(true);
    });

    it("should define a category, active, and sort order index", () => {
      const indexes = ServiceClassification.schema.indexes();

      expect(
        indexes.some(
          ([fields]) =>
            fields.category_id === 1 &&
            fields.is_active === 1 &&
            fields.sort_order === 1,
        ),
      ).toBe(true);
    });
  });
});
