import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import dns from "node:dns";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { SUPPORTED_LANGUAGES } from "../../../../../models/shared/localization/localization.constants.js";

import Service from "../../../../../models/personas/users/serviceProvider/service/service.model.js";
import ServiceCategory from "../../../../../models/personas/users/serviceProvider/service/serviceCategory.model.js";
import ServiceClassification from "../../../../../models/personas/users/serviceProvider/service/serviceClassification.model.js";

import {
  createServiceClassification,
  deleteServiceClassification,
  getServiceClassificationById,
  getServiceClassificationsByCategory,
  updateServiceClassification,
} from "./serviceClassification.service.js";

const MONGODB_TEST_URI = process.env.MONGODB_TEST_URI;

const describeIntegration = describe.skipIf(!MONGODB_TEST_URI);

function createLocalizedName({ ar, en }, suffix = "") {
  return Object.fromEntries(
    SUPPORTED_LANGUAGES.map((language) => {
      if (language === "ar") {
        return [language, suffix ? `${ar}-${suffix}` : ar];
      }

      if (language === "en") {
        return [language, suffix ? `${en} ${suffix}` : en];
      }

      return [
        language,
        suffix ? `${en} (${language}) ${suffix}` : `${en} (${language})`,
      ];
    }),
  );
}

describeIntegration(
  "ServiceClassification Service Integration",
  () => {
    const suffix = randomUUID();

    let isConnected = false;
    let classificationSequence = 0;

    const createdIds = {
      services: [],
      categories: [],
      classifications: [],
    };

    let category;
    let anotherCategory;

    const createClassificationData = (overrides = {}) => {
      const sequence = classificationSequence++;

      const slug =
        sequence === 0
          ? `service-classification-${suffix}`
          : `service-classification-${suffix}-${sequence}`;

      return {
        category_id: category._id,
        name: createLocalizedName({
          ar: `تصنيف الخدمات ${suffix}`,
          en: `Service Classification ${suffix}`,
        }),
        slug,
        description: {
          ar: "وصف التصنيف",
          en: "Classification description",
        },
        ...overrides,
      };
    };

    async function createTestClassification(overrides = {}) {
      const classification = await createServiceClassification(
        createClassificationData(overrides),
      );

      createdIds.classifications.push(classification._id);

      return classification;
    }

    beforeAll(async () => {
      const dnsServers = process.env.MONGODB_DNS_SERVERS?.split(",")
        .map((server) => server.trim())
        .filter(Boolean);

      if (dnsServers?.length) {
        dns.setServers(dnsServers);
      }

      if (
        typeof MONGODB_TEST_URI !== "string" ||
        !/^mongodb(\+srv)?:\/\//.test(MONGODB_TEST_URI)
      ) {
        throw new Error(
          "Invalid MONGODB_TEST_URI. " +
            "It must start with mongodb:// or mongodb+srv://",
        );
      }

      await mongoose.connect(MONGODB_TEST_URI, {
        serverSelectionTimeoutMS: 10000,
        connectTimeoutMS: 10000,
      });

      isConnected = true;

      await Promise.all([
        Service.init(),
        ServiceCategory.init(),
        ServiceClassification.init(),
      ]);

      category = await ServiceCategory.create({
        name:createLocalizedName( {
          ar: `فئة الاختبار ${suffix}`,
          en: `Test Category ${suffix}`,
        }),
        slug: `test-category-${suffix}`,
      });

      createdIds.categories.push(category._id);

      anotherCategory = await ServiceCategory.create({
        name:createLocalizedName( {
          ar: `فئة أخرى ${suffix}`,
          en: `Another Category ${suffix}`,
        }),
        slug: `another-category-${suffix}`,
      });

      createdIds.categories.push(anotherCategory._id);
    }, 30000);

    afterAll(async () => {
      if (!isConnected) {
        return;
      }

      try {
        await Promise.all([
          Service.deleteMany({
            _id: { $in: createdIds.services },
          }),
          ServiceClassification.deleteMany({
            _id: { $in: createdIds.classifications },
          }),
          ServiceCategory.deleteMany({
            _id: { $in: createdIds.categories },
          }),
        ]);
      } finally {
        await mongoose.disconnect();
        isConnected = false;
      }
    }, 30000);

    describe("createServiceClassification", () => {
      it("should create a classification with a valid category", async () => {
        const classification = await createTestClassification();

        expect(classification).toBeDefined();

        expect(classification.category_id.toString()).toBe(
          category._id.toString(),
        );

        expect(classification.slug).toBe(`service-classification-${suffix}`);
      });

      it("should reject null classification data", async () => {
        await expect(createServiceClassification(null)).rejects.toMatchObject({
          statusCode: 400,
          code: "INVALID_SERVICE_CLASSIFICATION_DATA",
        });
      });

      it("should reject an array as classification data", async () => {
        await expect(createServiceClassification([])).rejects.toMatchObject({
          statusCode: 400,
          code: "INVALID_SERVICE_CLASSIFICATION_DATA",
        });
      });

      it("should reject unknown classification fields", async () => {
        await expect(
          createServiceClassification(
            createClassificationData({
              unknown_field: "unexpected",
            }),
          ),
        ).rejects.toMatchObject({
          statusCode: 400,
          code: "INVALID_SERVICE_CLASSIFICATION_FIELDS",
        });
      });

      it("should reject a missing category_id", async () => {
        const data = createClassificationData();
        delete data.category_id;

        await expect(createServiceClassification(data)).rejects.toMatchObject({
          statusCode: 400,
          code: "INVALID_REFERENCE",
        });
      });

      it("should reject an invalid category ID", async () => {
        await expect(
          createServiceClassification(
            createClassificationData({
              category_id: "invalid-id",
            }),
          ),
        ).rejects.toMatchObject({
          statusCode: 400,
          code: "INVALID_REFERENCE",
        });
      });

      it("should reject a category that does not exist", async () => {
        await expect(
          createServiceClassification(
            createClassificationData({
              category_id: new mongoose.Types.ObjectId(),
            }),
          ),
        ).rejects.toMatchObject({
          statusCode: 404,
          code: "NOT_FOUND",
        });
      });

      it("should reject an inactive category", async () => {
        const inactiveCategory = await ServiceCategory.create({
          name: {
            ar: `فئة غير نشطة ${suffix}`,
            en: `Inactive Category ${suffix}`,
          },
          slug: `inactive-category-${suffix}`,
          is_active: false,
        });

        createdIds.categories.push(inactiveCategory._id);

        await expect(
          createServiceClassification(
            createClassificationData({
              category_id: inactiveCategory._id,
            }),
          ),
        ).rejects.toMatchObject({
          statusCode: 400,
          code: "INACTIVE_SERVICE_CATEGORY",
        });
      });

      it("should reject a missing Arabic name", async () => {
        await expect(
          createServiceClassification(
            createClassificationData({
              name: {
                en: "Classification",
              },
            }),
          ),
        ).rejects.toMatchObject({
          name: "ValidationError",
        });
      });

      it("should reject an invalid slug", async () => {
        await expect(
          createServiceClassification(
            createClassificationData({
              slug: "Invalid Slug",
            }),
          ),
        ).rejects.toMatchObject({
          name: "ValidationError",
        });
      });

      it("should reject a duplicate slug within the same category", async () => {
        const slug = `duplicate-${suffix}`;

        await createTestClassification({ slug });

        await expect(
          createServiceClassification(createClassificationData({ slug })),
        ).rejects.toMatchObject({
          statusCode: 409,
          code: "DUPLICATE_SERVICE_CLASSIFICATION_SLUG",
        });
      });

      it("should allow the same slug in another category", async () => {
        const slug = `shared-slug-${suffix}`;

        await createTestClassification({ slug });

        const classification = await createServiceClassification(
          createClassificationData({
            category_id: anotherCategory._id,
            slug,
          }),
        );

        createdIds.classifications.push(classification._id);

        expect(classification.slug).toBe(slug);
        expect(classification.category_id.toString()).toBe(
          anotherCategory._id.toString(),
        );
      });

      it("should normalize the slug before saving", async () => {
        const classification = await createTestClassification({
          slug: `  UPPER-CASE-${suffix}  `,
        });

        expect(classification.slug).toBe(`upper-case-${suffix}`);
      });

      it("should use default values when optional fields are omitted", async () => {
        const classification = await createServiceClassification({
          category_id: category._id,
          name: createLocalizedName({
            ar: `اسم ${suffix}`,
            en: `Name ${suffix}`,
          }),
          slug: `defaults-${suffix}`,
        });

        createdIds.classifications.push(classification._id);

        expect(classification.description).toBeNull();
        expect(classification.is_active).toBe(true);
        expect(classification.sort_order).toBe(0);
      });
    });

    describe("updateServiceClassification", () => {
it("should update a classification while preserving unchanged fields", async () => {
  const classification = await createTestClassification();

  const updated = await updateServiceClassification(classification._id, {
    description: {
      ar: "وصف جديد",
      en: "Updated description",
    },
  });

  expect(updated.description.get("ar")).toBe("وصف جديد");

  expect(updated.name.get("en")).toBe(classification.name.get("en"));

  expect(updated.category_id.toString()).toBe(category._id.toString());
});

      it("should reject an invalid classification ID", async () => {
        await expect(
          updateServiceClassification("invalid-id", {
            slug: "updated-slug",
          }),
        ).rejects.toMatchObject({
          statusCode: 400,
          code: "INVALID_REFERENCE",
        });
      });

      it("should reject null update data", async () => {
        const classification = await createTestClassification();

        await expect(
          updateServiceClassification(classification._id, null),
        ).rejects.toMatchObject({
          statusCode: 400,
          code: "INVALID_SERVICE_CLASSIFICATION_DATA",
        });
      });

      it("should reject an array as update data", async () => {
        const classification = await createTestClassification();

        await expect(
          updateServiceClassification(classification._id, []),
        ).rejects.toMatchObject({
          statusCode: 400,
          code: "INVALID_SERVICE_CLASSIFICATION_DATA",
        });
      });

      it("should reject unknown update fields", async () => {
        const classification = await createTestClassification();

        await expect(
          updateServiceClassification(classification._id, {
            unknown_field: "unexpected",
          }),
        ).rejects.toMatchObject({
          statusCode: 400,
          code: "INVALID_SERVICE_CLASSIFICATION_FIELDS",
        });
      });

      it("should reject changing category_id", async () => {
        const classification = await createTestClassification();

        await expect(
          updateServiceClassification(classification._id, {
            category_id: anotherCategory._id,
          }),
        ).rejects.toMatchObject({
          statusCode: 400,
          code: "INVALID_SERVICE_CLASSIFICATION_FIELDS",
        });
      });

      it("should reject updating a classification that does not exist", async () => {
        await expect(
          updateServiceClassification(new mongoose.Types.ObjectId(), {
            slug: "updated-slug",
          }),
        ).rejects.toMatchObject({
          statusCode: 404,
          code: "NOT_FOUND",
        });
      });

      it("should reject updating when the parent category becomes inactive", async () => {
        const classification = await createTestClassification();

const categoryDocument = await ServiceCategory.findById(category._id);

categoryDocument.is_active = false;
await categoryDocument.save();

        try {
          await expect(
            updateServiceClassification(classification._id, {
              slug: `updated-${suffix}`,
            }),
          ).rejects.toMatchObject({
            statusCode: 400,
            code: "INACTIVE_SERVICE_CATEGORY",
          });
        } finally {
categoryDocument.is_active = true;
await categoryDocument.save();
        }
      });

      it("should reject a duplicate slug during update", async () => {
        const first = await createTestClassification({
          slug: `first-${suffix}`,
        });

        await createTestClassification({
          slug: `second-${suffix}`,
        });

        await expect(
          updateServiceClassification(first._id, {
            slug: `second-${suffix}`,
          }),
        ).rejects.toMatchObject({
          statusCode: 409,
          code: "DUPLICATE_SERVICE_CLASSIFICATION_SLUG",
        });
      });

      it("should allow keeping the same slug during update", async () => {
        const classification = await createTestClassification({
          slug: `unchanged-${suffix}`,
        });

        const updated = await updateServiceClassification(classification._id, {
          name: createLocalizedName({
            ar: "اسم محدث",
            en: "Updated Name",
          }),
        });

        expect(updated.slug).toBe(`unchanged-${suffix}`);
      });

      it("should update the active status", async () => {
        const classification = await createTestClassification();

        const updated = await updateServiceClassification(classification._id, {
          is_active: false,
        });

        expect(updated.is_active).toBe(false);
      });

      it("should update sort_order", async () => {
        const classification = await createTestClassification();

        const updated = await updateServiceClassification(classification._id, {
          sort_order: 10,
        });

        expect(updated.sort_order).toBe(10);
      });

      it("should reject invalid updated classification data", async () => {
        const classification = await createTestClassification();

        await expect(
          updateServiceClassification(classification._id, {
            name: {
              ar: "أ",
              en: "A",
            },
          }),
        ).rejects.toMatchObject({
          name: "ValidationError",
        });
      });

      it("should normalize an updated slug", async () => {
        const classification = await createTestClassification();

        const updated = await updateServiceClassification(classification._id, {
          slug: `  UPDATED-${suffix}  `,
        });

        expect(updated.slug).toBe(`updated-${suffix}`);
      });
    });

    describe("deleteServiceClassification", () => {
      it("should delete an unused classification", async () => {
        const classification = await createTestClassification();

        await deleteServiceClassification(classification._id);

        createdIds.classifications = createdIds.classifications.filter(
          (id) => id.toString() !== classification._id.toString(),
        );

        const result = await ServiceClassification.findById(classification._id);

        expect(result).toBeNull();
      });

      it("should reject deleting a classification with an invalid ID", async () => {
        await expect(
          deleteServiceClassification("invalid-id"),
        ).rejects.toMatchObject({
          statusCode: 400,
          code: "INVALID_REFERENCE",
        });
      });

      it("should reject deleting a classification that does not exist", async () => {
        await expect(
          deleteServiceClassification(new mongoose.Types.ObjectId()),
        ).rejects.toMatchObject({
          statusCode: 404,
          code: "NOT_FOUND",
        });
      });

      it("should prevent deleting a classification used by a service", async () => {
        const classification = await createTestClassification();

        const service = await Service.create({
          service_provider_profile_id: new mongoose.Types.ObjectId(),
          service_title: `Test Service ${suffix}`,
          service_category_id: category._id,
          service_classification_id: classification._id,
          service_mode: "remote",
          service_scope: [],
        });

        createdIds.services.push(service._id);

        await expect(
          deleteServiceClassification(classification._id),
        ).rejects.toMatchObject({
          statusCode: 409,
          code: "SERVICE_CLASSIFICATION_IN_USE",
        });
      });
    });

    describe("getServiceClassificationById", () => {
      it("should retrieve an existing classification", async () => {
        const classification = await createTestClassification();

        const result = await getServiceClassificationById(classification._id);

        expect(result._id.toString()).toBe(classification._id.toString());
      });

      it("should reject an invalid classification ID", async () => {
        await expect(
          getServiceClassificationById("invalid-id"),
        ).rejects.toMatchObject({
          statusCode: 400,
          code: "INVALID_REFERENCE",
        });
      });

      it("should reject retrieving a classification that does not exist", async () => {
        await expect(
          getServiceClassificationById(new mongoose.Types.ObjectId()),
        ).rejects.toMatchObject({
          statusCode: 404,
          code: "NOT_FOUND",
        });
      });
    });

    describe("getServiceClassificationsByCategory", () => {
      it("should retrieve classifications belonging to a category", async () => {
        const first = await createTestClassification({
          slug: `first-list-${suffix}`,
          sort_order: 2,
        });

        const second = await createTestClassification({
          slug: `second-list-${suffix}`,
          sort_order: 1,
        });

        const results = await getServiceClassificationsByCategory(category._id);

        const returnedIds = results.map((item) => item._id.toString());

        expect(returnedIds).toContain(first._id.toString());
        expect(returnedIds).toContain(second._id.toString());

        expect(
          results.every(
            (item) => item.category_id.toString() === category._id.toString(),
          ),
        ).toBe(true);
      });

      it("should sort classifications by sort_order ascending", async () => {
        await createTestClassification({
          slug: `higher-order-${suffix}`,
          sort_order: 20,
        });

        await createTestClassification({
          slug: `lower-order-${suffix}`,
          sort_order: 1,
        });

        const results = await getServiceClassificationsByCategory(category._id);

        const orders = results.map((item) => item.sort_order);

        expect(orders).toEqual([...orders].sort((a, b) => a - b));
      });

      it("should reject an invalid category ID", async () => {
        await expect(
          getServiceClassificationsByCategory("invalid-id"),
        ).rejects.toMatchObject({
          statusCode: 400,
          code: "INVALID_REFERENCE",
        });
      });

      it("should reject a category that does not exist", async () => {
        await expect(
          getServiceClassificationsByCategory(new mongoose.Types.ObjectId()),
        ).rejects.toMatchObject({
          statusCode: 404,
          code: "NOT_FOUND",
        });
      });

it("should allow retrieving classifications from an inactive category", async () => {
  const categoryDocument = await ServiceCategory.findById(category._id);

  categoryDocument.is_active = false;
  await categoryDocument.save();

  try {
    const results = await getServiceClassificationsByCategory(category._id);

    expect(Array.isArray(results)).toBe(true);
  } finally {
    categoryDocument.is_active = true;
    await categoryDocument.save();
  }
});
    });
  },
  30000,
);
