import mongoose from "mongoose";
import { describe, expect, it } from "vitest";

import { SUPPORTED_LANGUAGES } from "./localization.constants.js";

import {
  localizedNameField,
  localizedDescriptionField,
  localizedTextSchemaPlugin,
} from "./localizedText.schema.js";

const testSchema = new mongoose.Schema(
  {
    is_active: {
      type: Boolean,
      required: true,
      default: false,
    },

    isActive: {
      type: Boolean,
      required: true,
      default: false,
    },

    name: localizedNameField,

    description: localizedDescriptionField,
  },
  {
    strict: "throw",
    versionKey: false,
    bufferCommands: false,
  },
);

testSchema.plugin(localizedTextSchemaPlugin);

const TestModel = mongoose.model("LocalizedTextSchemaTest", testSchema);

const createCompleteTranslations = () =>
  Object.fromEntries(
    SUPPORTED_LANGUAGES.map((language) => [
      language,
      `Translation ${language}`,
    ]),
  );

const createValidDocument = (overrides = {}) =>
  new TestModel({
    is_active: false,
    name: createCompleteTranslations(),
    ...overrides,
  });

const expectProtectedUpdate = async (query) => {
  await expect(query.exec()).rejects.toThrow(
/Direct .* operations cannot modify "name", "is_active", or "isActive"/
  );
};

describe("Localized Text Schema", () => {
  describe("Localized Name", () => {
    it("should accept a complete translation map", async () => {
      const document = createValidDocument({
        is_active: true,
      });

      await expect(document.validate()).resolves.toBeUndefined();
    });

    it("should require all supported languages when active", async () => {
      const translations = createCompleteTranslations();

      delete translations.ar;

      const document = createValidDocument({
        is_active: true,
        name: translations,
      });

      await expect(document.validate()).rejects.toThrow();
    });

    it("should allow incomplete translations when inactive", async () => {
      const document = createValidDocument({
        is_active: false,
        name: {
          en: "English Name",
          ar: "الاسم العربي",
        },
      });

      await expect(document.validate()).resolves.toBeUndefined();
    });

    it("should reject unsupported language codes", async () => {
      const document = createValidDocument({
        name: {
          ...createCompleteTranslations(),
          xx: "Unsupported Language",
        },
      });

      await expect(document.validate()).rejects.toThrow();
    });

    it("should reject empty translations", async () => {
      const document = createValidDocument({
        name: {
          ...createCompleteTranslations(),
          en: "   ",
        },
      });

      await expect(document.validate()).rejects.toThrow();
    });

    it("should reject translations shorter than the minimum length", async () => {
      const document = createValidDocument({
        name: {
          ...createCompleteTranslations(),
          en: "A",
        },
      });

      await expect(document.validate()).rejects.toThrow();
    });

    it("should reject translations longer than 100 characters", async () => {
      const document = createValidDocument({
        name: {
          ...createCompleteTranslations(),
          en: "A".repeat(101),
        },
      });

      await expect(document.validate()).rejects.toThrow();
    });

    it("should trim translation values", async () => {
      const document = createValidDocument({
        name: {
          ...createCompleteTranslations(),
          en: "  English Name  ",
        },
      });

      await document.validate();

      expect(document.name.get("en")).toBe("English Name");
    });

    it("should reject missing name when active", async () => {
      const document = createValidDocument({
        is_active: true,
        name: undefined,
      });

      await expect(document.validate()).rejects.toThrow();
    });

    it("should require all supported languages when isActive is true", async () => {
      const translations = createCompleteTranslations();
      delete translations.ar;

      const document = createValidDocument({
        isActive: true,
        name: translations,
      });

      await expect(document.validate()).rejects.toThrow();
    });

    it("should allow incomplete translations when isActive is false", async () => {
      const document = createValidDocument({
        isActive: false,
        name: {
          en: "English Name",
          ar: "الاسم العربي",
        },
      });

      await expect(document.validate()).resolves.toBeUndefined();
    });

    it("should reject missing name when isActive is true", async () => {
      const document = createValidDocument({
        isActive: true,
        name: undefined,
      });

      await expect(document.validate()).rejects.toThrow();
    });
  });

  describe("Document Activation", () => {
    it("should reject activation when translations are incomplete", async () => {
      const document = createValidDocument({
        is_active: false,
        name: {
          en: "English Name",
          ar: "الاسم العربي",
        },
      });

      document.is_active = true;

      await expect(document.validate()).rejects.toThrow();
    });

    it("should allow activation after completing all translations", async () => {
      const document = createValidDocument({
        is_active: false,
        name: {
          en: "English Name",
          ar: "الاسم العربي",
        },
      });

      document.name = createCompleteTranslations();
      document.is_active = true;

      await expect(document.validate()).resolves.toBeUndefined();
    });

    it("should reject removing a translation from an active document", async () => {
      const document = createValidDocument({
        is_active: true,
      });

      document.name.delete("ar");

      await expect(document.validate()).rejects.toThrow();
    });
    it("should reject activation with incomplete translations using isActive", async () => {
      const document = createValidDocument({
        isActive: false,
        name: {
          en: "English Name",
          ar: "الاسم العربي",
        },
      });

      document.isActive = true;

      await expect(document.validate()).rejects.toThrow();
    });
  });

  describe("Localized Description", () => {
    it("should allow an undefined description", async () => {
      const document = createValidDocument({
        description: undefined,
      });

      await expect(document.validate()).resolves.toBeUndefined();
    });

    it("should allow partial translations", async () => {
      const document = createValidDocument({
        description: {
          en: "English description",
          ar: "الوصف العربي",
        },
      });

      await expect(document.validate()).resolves.toBeUndefined();
    });

    it("should reject unsupported language codes", async () => {
      const document = createValidDocument({
        description: {
          xx: "Unsupported Language",
        },
      });

      await expect(document.validate()).rejects.toThrow();
    });

    it("should reject empty translation values", async () => {
      const document = createValidDocument({
        description: {
          en: "   ",
        },
      });

      await expect(document.validate()).rejects.toThrow();
    });

    it("should reject translations shorter than the minimum length", async () => {
      const document = createValidDocument({
        description: {
          en: "A",
        },
      });

      await expect(document.validate()).rejects.toThrow();
    });

    it("should reject translations longer than 500 characters", async () => {
      const document = createValidDocument({
        description: {
          en: "A".repeat(501),
        },
      });

      await expect(document.validate()).rejects.toThrow();
    });
  });

  describe("Protected Query Updates", () => {
    const filter = {
      _id: new mongoose.Types.ObjectId(),
    };

    it("should reject updateOne when modifying is_active", async () => {
      await expectProtectedUpdate(
        TestModel.updateOne(filter, {
          $set: {
            is_active: true,
          },
        }),
      );
    });

    it("should reject findOneAndReplace when replacing protected fields", async () => {
      await expectProtectedUpdate(
        TestModel.findOneAndReplace(filter, {
          is_active: true,
          name: createCompleteTranslations(),
        }),
      );
    });

    it("should reject updateMany when modifying name", async () => {
      await expectProtectedUpdate(
        TestModel.updateMany(filter, {
          $set: {
            name: createCompleteTranslations(),
          },
        }),
      );
    });

    it("should reject findOneAndUpdate when modifying a nested translation", async () => {
      await expectProtectedUpdate(
        TestModel.findOneAndUpdate(filter, {
          $set: {
            "name.en": "Updated English Name",
          },
        }),
      );
    });

    it("should reject updates that unset name", async () => {
      await expectProtectedUpdate(
        TestModel.updateOne(filter, {
          $unset: {
            name: 1,
          },
        }),
      );
    });

    it("should reject updates that rename another field to name", async () => {
      await expectProtectedUpdate(
        TestModel.updateOne(filter, {
          $rename: {
            description: "name",
          },
        }),
      );
    });

    it("should reject replaceOne when replacing protected fields", async () => {
      await expectProtectedUpdate(
        TestModel.replaceOne(filter, {
          is_active: true,
          name: createCompleteTranslations(),
        }),
      );
    });

    it("should reject update pipelines", async () => {
      await expectProtectedUpdate(
        TestModel.updateOne(
          filter,
          [
            {
              $set: {
                is_active: true,
              },
            },
          ],
          {
            updatePipeline: true,
          },
        ),
      );
    });

    it("should allow query updates to description", async () => {
      let executionError;

      try {
        await TestModel.updateOne(filter, {
          $set: {
            description: {
              en: "Updated English description",
            },
          },
        }).exec();
      } catch (error) {
        executionError = error;
      }

      // The test model has no database connection.
      // A connection error is expected, but the localization
      // protection middleware must not reject this update.
      expect(executionError).toBeDefined();

      expect(executionError.message).not.toMatch(
    /Direct .* operations cannot modify "name", "is_active", or "isActive"/
      );
    });

    it("should allow findOneAndReplace when protected fields are not modified", async () => {
      let executionError;

      try {
        await TestModel.findOneAndReplace(filter, {
          description: {
            en: "Updated English description",
          },
        }).exec();
      } catch (error) {
        executionError = error;
      }

      // A connection error is expected because the test
      // model does not use a database connection.
      expect(executionError).toBeDefined();

      expect(executionError.message).not.toMatch(
    /Direct .* operations cannot modify "name", "is_active", or "isActive"/
      );
    });
    it("should reject updateOne when modifying isActive", async () => {
      await expectProtectedUpdate(
        TestModel.updateOne(filter, {
          $set: {
            isActive: true,
          },
        }),
      );
    });

    it("should reject findOneAndUpdate when modifying isActive", async () => {
      await expectProtectedUpdate(
        TestModel.findOneAndUpdate(filter, {
          $set: {
            isActive: false,
          },
        }),
      );
    });
  });

  describe("Schema Configuration", () => {
    it("should use Map for localized name", () => {
      expect(testSchema.path("name").instance).toBe("Map");
    });

    it("should use Map for localized description", () => {
      expect(testSchema.path("description").instance).toBe("Map");
    });

    it("should register the localized text plugin", () => {
      expect(
        testSchema.plugins.some(({ fn }) => fn === localizedTextSchemaPlugin),
      ).toBe(true);
    });

    it("should preserve all supported language codes", () => {
      expect(SUPPORTED_LANGUAGES).toHaveLength(19);
    });
  });
});
