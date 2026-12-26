import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import dns from "node:dns";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { SUPPORTED_LANGUAGES } from "../../../../../models/shared/localization/localization.constants.js";

import Service from "../../../../../models/personas/users/serviceProvider/service/service.model.js";
import ServiceCategory from "../../../../../models/personas/users/serviceProvider/service/serviceCategory.model.js";
import ServiceClassification from "../../../../../models/personas/users/serviceProvider/service/serviceClassification.model.js";
import ServiceProviderProfile from "../../../../../models/personas/users/serviceProvider/serviceProvider.model.js";

import City from "../../../../../models/address/city.model.js";
import Country from "../../../../../models/address/country.model.js";
import Region from "../../../../../models/address/region.model.js";

import {
  createService,
  deleteService,
  getServiceById,
  getServicesByProvider,
  updateService,
} from "./service.service.js";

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
  "Service Service Integration",
  () => {
    const suffix = randomUUID();

    let isConnected = false;

    const createdIds = {
      services: [],
      profiles: [],
      categories: [],
      classifications: [],
      countries: [],
      cities: [],
      regions: [],
    };

    let profile;
    let category;
    let classification;
    let country;
    let city;
    let region;

    const createServiceData = (overrides = {}) => ({
      service_provider_profile_id: profile._id,
      service_title: `Plumbing Service ${suffix}`,
      service_category_id: category._id,
      service_classification_id: classification._id,
      service_description: "Professional plumbing services.",
      service_mode: "at_customer_location",
      service_scope: [
        {
          area_type: "city",
          area_id: city._id,
        },
      ],
      ...overrides,
    });

    async function createTestService(overrides = {}) {
      const service = await createService(createServiceData(overrides));

      createdIds.services.push(service._id);

      return service;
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
        ServiceProviderProfile.init(),
        ServiceCategory.init(),
        ServiceClassification.init(),
        Country.init(),
        City.init(),
        Region.init(),
      ]);


country = await Country.create({
  name: createLocalizedName({ ar: "لبنان", en: "Lebanon" }, suffix),
  code: "LB",
});

createdIds.countries.push(country._id);

city = await City.create({
  name: createLocalizedName({ ar: "بيروت", en: "Beirut" }, suffix),
  slug: `beirut-${suffix}`,
  country: country._id,
});

createdIds.cities.push(city._id);

region = await Region.create({
  name: createLocalizedName({ ar: "الحمرا", en: "Hamra" }, suffix),
  slug: `hamra-${suffix}`,
  city: city._id,
});

createdIds.regions.push(region._id);


      profile = await ServiceProviderProfile.create({
        user_id: new mongoose.Types.ObjectId(),
        languages: ["ar", "en"],
      });

      createdIds.profiles.push(profile._id);

      category = await ServiceCategory.create({
        name: createLocalizedName({
          ar: `خدمات-${suffix}`,
          en: `Services ${suffix}`,
        }),
        slug: `services-${suffix}`,
      });

      createdIds.categories.push(category._id);

      classification = await ServiceClassification.create({
        category_id: category._id,
        name: createLocalizedName({
          ar: `سباكة-${suffix}`,
          en: `Plumbing ${suffix}`,
        }),
        slug: `plumbing-${suffix}`,
      });

      createdIds.classifications.push(classification._id);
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
          ServiceProviderProfile.deleteMany({
            _id: { $in: createdIds.profiles },
          }),
          Region.deleteMany({
            _id: { $in: createdIds.regions },
          }),
          City.deleteMany({
            _id: { $in: createdIds.cities },
          }),
          Country.deleteMany({
            _id: { $in: createdIds.countries },
          }),
        ]);
      } finally {
        await mongoose.disconnect();
        isConnected = false;
      }
    }, 30000);

    describe("createService", () => {
      it("should create a service with valid references", async () => {
        const service = await createTestService();

        expect(service).toBeDefined();

        expect(service.service_provider_profile_id.toString()).toBe(
          profile._id.toString(),
        );

        expect(service.service_category_id.toString()).toBe(
          category._id.toString(),
        );

        expect(service.service_classification_id.toString()).toBe(
          classification._id.toString(),
        );
      });

      it("should reject null service data", async () => {
        await expect(createService(null)).rejects.toMatchObject({
          statusCode: 400,
          code: "INVALID_SERVICE_DATA",
        });
      });

      it("should reject an array as service data", async () => {
        await expect(createService([])).rejects.toMatchObject({
          statusCode: 400,
          code: "INVALID_SERVICE_DATA",
        });
      });

      it("should reject unknown service fields", async () => {
        await expect(
          createService(
            createServiceData({
              unknown_field: "value",
            }),
          ),
        ).rejects.toMatchObject({
          statusCode: 400,
          code: "INVALID_SERVICE_FIELDS",
        });
      });

      it("should reject a missing service provider profile ID", async () => {
        const data = createServiceData();
        delete data.service_provider_profile_id;

        await expect(createService(data)).rejects.toMatchObject({
          statusCode: 400,
          code: "INVALID_REFERENCE",
        });
      });

      it("should reject a missing service provider profile", async () => {
        const missingProfileId = new mongoose.Types.ObjectId();

        await expect(
          createService(
            createServiceData({
              service_provider_profile_id: missingProfileId,
            }),
          ),
        ).rejects.toMatchObject({
          statusCode: 404,
          code: "NOT_FOUND",
        });
      });

      it("should reject an invalid service provider ID", async () => {
        await expect(
          createService(
            createServiceData({
              service_provider_profile_id: "invalid-id",
            }),
          ),
        ).rejects.toMatchObject({
          statusCode: 400,
          code: "INVALID_REFERENCE",
        });
      });

      it("should reject an invalid service category ID", async () => {
        await expect(
          createService(
            createServiceData({
              service_category_id: "invalid-id",
            }),
          ),
        ).rejects.toMatchObject({
          statusCode: 400,
          code: "INVALID_REFERENCE",
        });
      });

      it("should reject a missing service category", async () => {
        await expect(
          createService(
            createServiceData({
              service_category_id: new mongoose.Types.ObjectId(),
            }),
          ),
        ).rejects.toMatchObject({
          statusCode: 404,
          code: "NOT_FOUND",
        });
      });

      it("should reject an inactive service category", async () => {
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
          createService(
            createServiceData({
              service_category_id: inactiveCategory._id,
            }),
          ),
        ).rejects.toMatchObject({
          statusCode: 400,
          code: "INACTIVE_SERVICE_CATEGORY",
        });
      });

      it("should reject an invalid service classification ID", async () => {
        await expect(
          createService(
            createServiceData({
              service_classification_id: "invalid-id",
            }),
          ),
        ).rejects.toMatchObject({
          statusCode: 400,
          code: "INVALID_REFERENCE",
        });
      });

      it("should reject a missing service classification", async () => {
        await expect(
          createService(
            createServiceData({
              service_classification_id: new mongoose.Types.ObjectId(),
            }),
          ),
        ).rejects.toMatchObject({
          statusCode: 404,
          code: "NOT_FOUND",
        });
      });

      it("should reject an inactive service classification", async () => {
        const inactiveClassification = await ServiceClassification.create({
          category_id: category._id,
          name: {
            ar: `تصنيف غير نشط ${suffix}`,
            en: `Inactive Classification ${suffix}`,
          },
          slug: `inactive-classification-${suffix}`,
          is_active: false,
        });

        createdIds.classifications.push(inactiveClassification._id);

        await expect(
          createService(
            createServiceData({
              service_classification_id: inactiveClassification._id,
            }),
          ),
        ).rejects.toMatchObject({
          statusCode: 400,
          code: "INACTIVE_SERVICE_CLASSIFICATION",
        });
      });

      it("should reject a classification belonging to another category", async () => {
        const anotherCategory = await ServiceCategory.create({
          name: createLocalizedName({
            ar: `فئة أخرى ${suffix}`,
            en: `Another Category ${suffix}`,
          }),
          slug: `another-category-${suffix}`,
        });

        createdIds.categories.push(anotherCategory._id);

        const anotherClassification = await ServiceClassification.create({
          category_id: anotherCategory._id,
          name: createLocalizedName({
            ar: `تصنيف آخر ${suffix}`,
            en: `Another Classification ${suffix}`,
          }),
          slug: `another-classification-${suffix}`,
        });

        createdIds.classifications.push(anotherClassification._id);

        await expect(
          createService(
            createServiceData({
              service_classification_id: anotherClassification._id,
            }),
          ),
        ).rejects.toMatchObject({
          statusCode: 400,
          code: "SERVICE_CLASSIFICATION_CATEGORY_MISMATCH",
        });
      });

      it("should allow multiple regions from the same city", async () => {
const anotherRegion = await Region.create({
  name: createLocalizedName(
    {
      ar: "منطقة أخرى",
      en: "Another Region",
    },
    suffix,
  ),
  slug: `another-region-${suffix}`,
  city: city._id,
});

        createdIds.regions.push(anotherRegion._id);

        const service = await createTestService({
          service_scope: [
            {
              area_type: "region",
              area_id: region._id,
            },
            {
              area_type: "region",
              area_id: anotherRegion._id,
            },
          ],
        });

        expect(service.service_scope).toHaveLength(2);
      });

      it("should reject selecting a city together with its region", async () => {
        await expect(
          createService(
            createServiceData({
              service_scope: [
                {
                  area_type: "city",
                  area_id: city._id,
                },
                {
                  area_type: "region",
                  area_id: region._id,
                },
              ],
            }),
          ),
        ).rejects.toMatchObject({
          statusCode: 400,
          code: "OVERLAPPING_SERVICE_SCOPE",
        });
      });

      it("should reject duplicate service scope areas", async () => {
        await expect(
          createService(
            createServiceData({
              service_scope: [
                {
                  area_type: "city",
                  area_id: city._id,
                },
                {
                  area_type: "city",
                  area_id: city._id,
                },
              ],
            }),
          ),
        ).rejects.toMatchObject({
          statusCode: 400,
          code: "DUPLICATE_SERVICE_SCOPE",
        });
      });

      it("should reject an inactive city", async () => {
const inactiveCity = await City.create({
  name: createLocalizedName(
    {
      ar: "مدينة غير نشطة",
      en: "Inactive City",
    },
    suffix,
  ),
  slug: `inactive-city-${suffix}`,
  country: country._id,
  isActive: false,
});

        createdIds.cities.push(inactiveCity._id);

        await expect(
          createService(
            createServiceData({
              service_scope: [
                {
                  area_type: "city",
                  area_id: inactiveCity._id,
                },
              ],
            }),
          ),
        ).rejects.toMatchObject({
          statusCode: 400,
          code: "INACTIVE_REFERENCE",
        });
      });

      it("should reject a region belonging to an inactive city", async () => {
const inactiveCity = await City.create({
  name: createLocalizedName(
    {
      ar: "مدينة أب غير نشطة",
      en: "Inactive Parent City",
    },
    suffix,
  ),
  slug: `inactive-parent-city-${suffix}`,
  country: country._id,
  isActive: false,
});

createdIds.cities.push(inactiveCity._id);

const childRegion = await Region.create({
  name: createLocalizedName(
    {
      ar: "منطقة فرعية",
      en: "Child Region",
    },
    suffix,
  ),
  slug: `child-region-${suffix}`,
  city: inactiveCity._id,
});

        createdIds.regions.push(childRegion._id);

        await expect(
          createService(
            createServiceData({
              service_scope: [
                {
                  area_type: "region",
                  area_id: childRegion._id,
                },
              ],
            }),
          ),
        ).rejects.toMatchObject({
          statusCode: 400,
          code: "INACTIVE_REFERENCE",
        });
      });

      it("should allow an empty scope for provider-location services", async () => {
        const service = await createTestService({
          service_mode: "at_provider_location",
          service_scope: [],
        });

        expect(service.service_scope).toHaveLength(0);
      });

      it("should allow an empty scope for remote services", async () => {
        const service = await createTestService({
          service_mode: "remote",
          service_scope: [],
        });

        expect(service.service_scope).toHaveLength(0);
      });

      it("should reject an empty scope for customer-location services", async () => {
        await expect(
          createService(
            createServiceData({
              service_mode: "at_customer_location",
              service_scope: [],
            }),
          ),
        ).rejects.toMatchObject({
          name: "ValidationError",
        });
      });
    });

    describe("updateService", () => {
      it("should update a service while preserving unchanged fields", async () => {
        const service = await createTestService();

        const updatedService = await updateService(service._id, {
          service_description: "Updated service description.",
        });

        expect(updatedService.service_description).toBe(
          "Updated service description.",
        );

        expect(updatedService.service_provider_profile_id.toString()).toBe(
          profile._id.toString(),
        );

        expect(updatedService.service_title).toBe(service.service_title);
      });

      it("should reject an invalid service ID", async () => {
        await expect(
          updateService("invalid-id", {
            service_description: "Updated description.",
          }),
        ).rejects.toMatchObject({
          statusCode: 400,
          code: "INVALID_REFERENCE",
        });
      });

      it("should reject null update data", async () => {
        const service = await createTestService();

        await expect(updateService(service._id, null)).rejects.toMatchObject({
          statusCode: 400,
          code: "INVALID_SERVICE_DATA",
        });
      });

      it("should reject an array as update data", async () => {
        const service = await createTestService();

        await expect(updateService(service._id, [])).rejects.toMatchObject({
          statusCode: 400,
          code: "INVALID_SERVICE_DATA",
        });
      });

      it("should preserve the existing service scope when updating another field", async () => {
        const service = await createTestService();

        const updatedService = await updateService(service._id, {
          service_description: "Updated description.",
        });

        expect(updatedService.service_scope).toHaveLength(1);

        expect(updatedService.service_scope[0].area_type).toBe("city");

        expect(updatedService.service_scope[0].area_id.toString()).toBe(
          city._id.toString(),
        );
      });

      it("should reject changing the service provider profile", async () => {
        const service = await createTestService();

        const anotherProfileId = new mongoose.Types.ObjectId();

        await expect(
          updateService(service._id, {
            service_provider_profile_id: anotherProfileId,
          }),
        ).rejects.toMatchObject({
          statusCode: 400,
          code: "INVALID_SERVICE_FIELDS",
        });
      });

      it("should validate the merged service scope when updating", async () => {
        const service = await createTestService();

        await expect(
          updateService(service._id, {
            service_scope: [
              {
                area_type: "city",
                area_id: city._id,
              },
              {
                area_type: "region",
                area_id: region._id,
              },
            ],
          }),
        ).rejects.toMatchObject({
          statusCode: 400,
          code: "OVERLAPPING_SERVICE_SCOPE",
        });
      });

      it("should reject changing the category without a matching classification", async () => {
        const service = await createTestService();

        const anotherCategory = await ServiceCategory.create({
          name: createLocalizedName({
            ar: `فئة تحديث ${suffix}`,
            en: `Update Category ${suffix}`,
          }),
          slug: `update-category-${suffix}`,
        });

        createdIds.categories.push(anotherCategory._id);

        await expect(
          updateService(service._id, {
            service_category_id: anotherCategory._id,
          }),
        ).rejects.toMatchObject({
          statusCode: 400,
          code: "SERVICE_CLASSIFICATION_CATEGORY_MISMATCH",
        });
      });

      it("should reject an invalid category ID during update", async () => {
        const service = await createTestService();

        await expect(
          updateService(service._id, {
            service_category_id: "invalid-id",
          }),
        ).rejects.toMatchObject({
          statusCode: 400,
          code: "INVALID_REFERENCE",
        });
      });

      it("should reject an invalid classification ID during update", async () => {
        const service = await createTestService();

        await expect(
          updateService(service._id, {
            service_classification_id: "invalid-id",
          }),
        ).rejects.toMatchObject({
          statusCode: 400,
          code: "INVALID_REFERENCE",
        });
      });

      it("should reject updating a service that does not exist", async () => {
        await expect(
          updateService(new mongoose.Types.ObjectId(), {
            service_description: "Updated description.",
          }),
        ).rejects.toMatchObject({
          statusCode: 404,
          code: "NOT_FOUND",
        });
      });

      it("should reject invalid update fields", async () => {
        const service = await createTestService();

        await expect(
          updateService(service._id, {
            unknown_field: "value",
          }),
        ).rejects.toMatchObject({
          statusCode: 400,
          code: "INVALID_SERVICE_FIELDS",
        });
      });

      it("should allow updating unrelated fields when the existing category is inactive", async () => {
        const service = await createTestService();

        const categoryDocument = await ServiceCategory.findById(category._id);

        categoryDocument.is_active = false;
        await categoryDocument.save();

        try {
          const updatedService = await updateService(service._id, {
            service_description: "Updated description with inactive category.",
          });

          expect(updatedService.service_description).toBe(
            "Updated description with inactive category.",
          );

          expect(updatedService.service_category_id.toString()).toBe(
            category._id.toString(),
          );
        } finally {
          categoryDocument.is_active = true;
          await categoryDocument.save();
        }
      });

      it("should allow updating unrelated fields when the existing classification is inactive", async () => {
        const service = await createTestService();

        const classificationDocument = await ServiceClassification.findById(
          classification._id,
        );

        classificationDocument.is_active = false;
        await classificationDocument.save();

        try {
          const updatedService = await updateService(service._id, {
            service_description:
              "Updated description with inactive classification.",
          });

          expect(updatedService.service_description).toBe(
            "Updated description with inactive classification.",
          );

          expect(updatedService.service_classification_id.toString()).toBe(
            classification._id.toString(),
          );
        } finally {
          classificationDocument.is_active = true;
          await classificationDocument.save();
        }
      });

      it("should reject changing to an inactive category", async () => {
        const service = await createTestService();

        const inactiveCategory = await ServiceCategory.create({
          name: {
            ar: `فئة غير نشطة للتحديث ${suffix}`,
            en: `Inactive Update Category ${suffix}`,
          },
          slug: `inactive-update-category-${suffix}`,
          is_active: false,
        });

        createdIds.categories.push(inactiveCategory._id);

        await expect(
          updateService(service._id, {
            service_category_id: inactiveCategory._id,
          }),
        ).rejects.toMatchObject({
          statusCode: 400,
          code: "INACTIVE_SERVICE_CATEGORY",
        });
      });

      it("should reject changing to an inactive classification", async () => {
        const service = await createTestService();

        const inactiveClassification = await ServiceClassification.create({
          category_id: category._id,
          name: {
            ar: `تصنيف غير نشط للتحديث ${suffix}`,
            en: `Inactive Update Classification ${suffix}`,
          },
          slug: `inactive-update-classification-${suffix}`,
          is_active: false,
        });

        createdIds.classifications.push(inactiveClassification._id);

        await expect(
          updateService(service._id, {
            service_classification_id: inactiveClassification._id,
          }),
        ).rejects.toMatchObject({
          statusCode: 400,
          code: "INACTIVE_SERVICE_CLASSIFICATION",
        });
      });
    });

    describe("deleteService", () => {
      it("should delete an existing service", async () => {
        const service = await createTestService();

        await deleteService(service._id);

        createdIds.services = createdIds.services.filter(
          (id) => id.toString() !== service._id.toString(),
        );

        const deletedService = await Service.findById(service._id);

        expect(deletedService).toBeNull();
      });

      it("should reject deleting a service with an invalid ID", async () => {
        await expect(deleteService("invalid-id")).rejects.toMatchObject({
          statusCode: 400,
          code: "INVALID_REFERENCE",
        });
      });

      it("should reject deleting a service that does not exist", async () => {
        await expect(
          deleteService(new mongoose.Types.ObjectId()),
        ).rejects.toMatchObject({
          statusCode: 404,
          code: "NOT_FOUND",
        });
      });
    });

    describe("getServiceById", () => {
      it("should retrieve an existing service", async () => {
        const service = await createTestService();

        const result = await getServiceById(service._id);

        expect(result._id.toString()).toBe(service._id.toString());
      });

      it("should reject retrieving a service with an invalid ID", async () => {
        await expect(getServiceById("invalid-id")).rejects.toMatchObject({
          statusCode: 400,
          code: "INVALID_REFERENCE",
        });
      });

      it("should reject retrieving a service that does not exist", async () => {
        await expect(
          getServiceById(new mongoose.Types.ObjectId()),
        ).rejects.toMatchObject({
          statusCode: 404,
          code: "NOT_FOUND",
        });
      });
    });

    describe("getServicesByProvider", () => {
      it("should retrieve services belonging to a provider", async () => {
        const firstService = await createTestService({
          service_title: `First Service ${suffix}`,
        });

        const secondService = await createTestService({
          service_title: `Second Service ${suffix}`,
        });

        const services = await getServicesByProvider(profile._id);

        expect(services.length).toBeGreaterThanOrEqual(2);

        const returnedIds = services.map((item) => item._id.toString());

        expect(returnedIds).toContain(firstService._id.toString());
        expect(returnedIds).toContain(secondService._id.toString());

        expect(
          services.every(
            (item) =>
              item.service_provider_profile_id.toString() ===
              profile._id.toString(),
          ),
        ).toBe(true);
      });

      it("should reject retrieving services with an invalid provider ID", async () => {
        await expect(getServicesByProvider("invalid-id")).rejects.toMatchObject(
          {
            statusCode: 400,
            code: "INVALID_REFERENCE",
          },
        );
      });

      it("should reject retrieving services for a missing provider", async () => {
        await expect(
          getServicesByProvider(new mongoose.Types.ObjectId()),
        ).rejects.toMatchObject({
          statusCode: 404,
          code: "NOT_FOUND",
        });
      });
    });
  },
  30000,
);
