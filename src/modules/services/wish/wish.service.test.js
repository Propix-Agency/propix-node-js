import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import dns from "node:dns";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import User from "../../models/personas/users/user/user.model.js";
import Wish from "../../models/wish/wish.model.js";

import PropertyAmenity from "../../models/property/propertyAmenity.model.js";
import PropertyCategory from "../../models/property/propertyCategory.model.js";
import PropertyClassification from "../../models/property/propertyClassification.model.js";

import ServiceCategory from "../../models/personas/users/serviceProvider/service/serviceCategory.model.js";
import ServiceClassification from "../../models/personas/users/serviceProvider/service/serviceClassification.model.js";

import City from "../../models/address/city.model.js";
import Country from "../../models/address/country.model.js";
import Region from "../../models/address/region.model.js";

import { SUPPORTED_LANGUAGES } from "../../models/shared/localization/localization.constants.js";

import {
  calculateWishExpirationDate,
  createWish,
  expireWishes,
  getWishById,
  getWishes,
  getWishesByUser,
  renewWish,
  updateWish,
  updateWishStatus,
} from "./wish.service.js";

// =====================================================
// Configuration
// الإعدادات
// =====================================================

const MONGODB_TEST_URI = process.env.MONGODB_TEST_URI;

const DNS_SERVERS = process.env.MONGODB_DNS_SERVERS?.split(",")
  .map((server) => server.trim())
  .filter(Boolean);

// =====================================================
// Test Helpers
// الأدوات المساعدة للاختبارات
// =====================================================

const uniqueSuffix = () => randomUUID().replaceAll("-", "");

const createLocalizedName = (value) =>
  new Map(
    SUPPORTED_LANGUAGES.map((language) => [language, `${value} ${language}`]),
  );

const createSlug = (value) => `${value}-${uniqueSuffix()}`;

const createTestUser = async (label = "User") => {
  return User.create({
    display_name: `${label} ${uniqueSuffix()}`,
  });
};

const createPropertyFixtures = async () => {
  const suffix = uniqueSuffix();

  const category = await PropertyCategory.create({
    name: createLocalizedName("Property Category"),
    slug: `property-category-${suffix}`,
  });

  const classification = await PropertyClassification.create({
    name: createLocalizedName("Property Classification"),
    slug: `property-classification-${suffix}`,
    category_id: category._id,
  });

  const secondCategory = await PropertyCategory.create({
    name: createLocalizedName("Second Property Category"),
    slug: `second-property-category-${suffix}`,
  });

  const secondClassification = await PropertyClassification.create({
    name: createLocalizedName("Second Property Classification"),
    slug: `second-property-classification-${suffix}`,
    category_id: secondCategory._id,
  });

  const amenity = await PropertyAmenity.create({
    name: createLocalizedName("Property Amenity"),
    slug: `property-amenity-${suffix}`,
  });

  const secondAmenity = await PropertyAmenity.create({
    name: createLocalizedName("Second Property Amenity"),
    slug: `second-property-amenity-${suffix}`,
  });

  return {
    category,
    classification,
    secondCategory,
    secondClassification,
    amenity,
    secondAmenity,
  };
};

const createServiceFixtures = async () => {
  const suffix = uniqueSuffix();

  const category = await ServiceCategory.create({
    name: createLocalizedName("Service Category"),
    slug: `service-category-${suffix}`,
  });

  const classification = await ServiceClassification.create({
    name: createLocalizedName("Service Classification"),
    slug: `service-classification-${suffix}`,
    category_id: category._id,
  });

  return {
    category,
    classification,
  };
};

const createGeographicFixtures = async () => {
  const suffix = uniqueSuffix();

  const country = await Country.create({
    name: createLocalizedName("Test Country", "دولة تجريبية"),
    code: "LB",
  });

  const city = await City.create({
    name: createLocalizedName("Test City", "مدينة تجريبية"),
    slug: `test-city-${suffix}`,
    country: country._id,
  });

  const secondCity = await City.create({
    name: createLocalizedName("Second Test City", "مدينة تجريبية ثانية"),
    slug: `second-test-city-${suffix}`,
    country: country._id,
  });

  const region = await Region.create({
    name: createLocalizedName("Test Region", "منطقة تجريبية"),
    slug: `test-region-${suffix}`,
    city: city._id,
  });

  const secondRegion = await Region.create({
    name: createLocalizedName("Second Test Region", "منطقة تجريبية ثانية"),
    slug: `second-test-region-${suffix}`,
    city: city._id,
  });

  const thirdRegion = await Region.create({
    name: createLocalizedName("Third Test Region", "منطقة تجريبية ثالثة"),
    slug: `third-test-region-${suffix}`,
    city: secondCity._id,
  });

  return {
    country,
    city,
    secondCity,
    region,
    secondRegion,
    thirdRegion,
  };
};

const propertyWishData = (fixtures, overrides = {}) => ({
  wish_type: "property",
  title: "Looking for an apartment",
  description: "A test property wish.",
  category_id: fixtures.category._id,
  classification_id: fixtures.classification._id,
  purposes: ["sale"],
  ...overrides,
});

const serviceWishData = (fixtures, overrides = {}) => ({
  wish_type: "service",
  title: "Looking for a plumber",
  description: "A test service wish.",
  category_id: fixtures.category._id,
  classification_id: fixtures.classification._id,
  service_mode: "remote",
  ...overrides,
});

const expectAppError = async (promise, code, statusCode) => {
  await expect(promise).rejects.toMatchObject({
    code,
    ...(statusCode !== undefined ? { statusCode } : {}),
  });
};

// Update activity through document.save().
// تحديث النشاط عبر تحميل الوثيقة ثم حفظها، احترامًا لقواعد Localization Schema.

const setActive = async (Model, id, isActive) => {
  const document = await Model.findById(id);

  if (!document) {
    throw new Error(`Cannot find ${Model.modelName} document: ${id}`);
  }

  document.is_active = isActive;

  return document.save();
};

// =====================================================
// Integration Test Suite
// مجموعة اختبارات التكامل
// =====================================================

describe.skipIf(!MONGODB_TEST_URI)("Wish Service Integration", () => {
  let property;
  let service;
  let geography;

  let owner;
  let anotherUser;

  const createdWishIds = [];

  // ---------------------------------------------------
  // Database Setup
  // إعداد قاعدة البيانات
  // ---------------------------------------------------

  beforeAll(async () => {
    if (!/^mongodb(\+srv)?:\/\//.test(MONGODB_TEST_URI)) {
      throw new Error("Invalid MONGODB_TEST_URI.");
    }

    if (DNS_SERVERS?.length) {
      dns.setServers(DNS_SERVERS);
    }

    await mongoose.connect(MONGODB_TEST_URI, {
      serverSelectionTimeoutMS: 10000,
      connectTimeoutMS: 10000,
    });

    await Promise.all([
      Wish.init(),
      User.init(),

      PropertyCategory.init(),
      PropertyClassification.init(),
      PropertyAmenity.init(),

      ServiceCategory.init(),
      ServiceClassification.init(),

      Country.init(),
      City.init(),
      Region.init(),
    ]);

    property = await createPropertyFixtures();
    service = await createServiceFixtures();
    geography = await createGeographicFixtures();

    owner = await createTestUser("Wish Owner");
    anotherUser = await createTestUser("Another User");
  }, 30000);

  // ---------------------------------------------------
  // Database Cleanup
  // تنظيف قاعدة البيانات
  // ---------------------------------------------------

  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      if (createdWishIds.length) {
        await Wish.deleteMany({
          _id: { $in: createdWishIds },
        });
      }

      const cleanup = async (Model, ids) => {
        const validIds = ids.filter(Boolean);

        if (validIds.length) {
          await Model.deleteMany({
            _id: { $in: validIds },
          });
        }
      };

      await Promise.all([
        cleanup(User, [owner?._id, anotherUser?._id]),

        cleanup(PropertyCategory, [
          property?.category?._id,
          property?.secondCategory?._id,
        ]),

        cleanup(PropertyClassification, [
          property?.classification?._id,
          property?.secondClassification?._id,
        ]),

        cleanup(PropertyAmenity, [
          property?.amenity?._id,
          property?.secondAmenity?._id,
        ]),

        cleanup(ServiceCategory, [service?.category?._id]),

        cleanup(ServiceClassification, [service?.classification?._id]),

        cleanup(Region, [geography?.region?._id, geography?.secondRegion?._id]),

        cleanup(City, [geography?.city?._id, geography?.secondCity?._id]),

        cleanup(Country, [geography?.country?._id]),
      ]);
    }

    await mongoose.disconnect();
  }, 30000);

  // ---------------------------------------------------
  // Local Helpers
  // أدوات خاصة بالاختبارات
  // ---------------------------------------------------

  const saveWish = async (data, userId = owner._id) => {
    const wish = await createWish(userId, data);

    createdWishIds.push(wish._id);

    return wish;
  };

  const createPropertyWish = async (overrides = {}, userId = owner._id) => {
    const {
      expires_at = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      renewal_count,
      renewed_at,
      ...wishOverrides
    } = overrides;

    const wish = await saveWish(
      propertyWishData(property, wishOverrides),
      userId,
    );

    const systemUpdates = {
      expires_at,
    };

    if (Object.hasOwn(overrides, "renewal_count")) {
      systemUpdates.renewal_count = renewal_count;
    }

    if (Object.hasOwn(overrides, "renewed_at")) {
      systemUpdates.renewed_at = renewed_at;
    }

    return Wish.findByIdAndUpdate(
      wish._id,
      {
        $set: systemUpdates,
      },
      {
        returnDocument: "after",
        runValidators: true,
      },
    );
  };

  const createServiceWish = async (overrides = {}, userId = owner._id) => {
    const {
      expires_at = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      ...wishOverrides
    } = overrides;

    const wish = await saveWish(
      serviceWishData(service, wishOverrides),
      userId,
    );

    return Wish.findByIdAndUpdate(
      wish._id,
      {
        $set: { expires_at },
      },
      {
        returnDocument: "after",
        runValidators: true,
      },
    );
  };

  // ===================================================
  // Calculate Wish Expiration Date — حساب تاريخ انتهاء الصلاحية
  // ===================================================

  describe("calculateWishExpirationDate", () => {
    it("should handle January 31 and return February 28", () => {
      const fromDate = new Date(2027, 0, 31);

      const result = calculateWishExpirationDate(fromDate);

      expect(result.getFullYear()).toBe(2027);
      expect(result.getMonth()).toBe(1);
      expect(result.getDate()).toBe(28);
    });

    it("should handle February 29 in a leap year and return March 29", () => {
      const fromDate = new Date(2028, 1, 29);

      const result = calculateWishExpirationDate(fromDate);

      expect(result.getFullYear()).toBe(2028);
      expect(result.getMonth()).toBe(2);
      expect(result.getDate()).toBe(29);
    });

    it("should handle March 31 and return April 30", () => {
      const fromDate = new Date(2027, 2, 31);

      const result = calculateWishExpirationDate(fromDate);

      expect(result.getFullYear()).toBe(2027);
      expect(result.getMonth()).toBe(3);
      expect(result.getDate()).toBe(30);
    });

    it("should handle December 31 and return January 31 of the next year", () => {
      const fromDate = new Date(2027, 11, 31);

      const result = calculateWishExpirationDate(fromDate);

      expect(result.getFullYear()).toBe(2028);
      expect(result.getMonth()).toBe(0);
      expect(result.getDate()).toBe(31);
    });

    it("should not modify the original date", () => {
      const fromDate = new Date(2027, 0, 31);
      const originalTimestamp = fromDate.getTime();

      calculateWishExpirationDate(fromDate);

      expect(fromDate.getTime()).toBe(originalTimestamp);
    });
  });

  // ===================================================
  // CREATE WISH
  // إنشاء رغبة
  // ===================================================

  describe("createWish", () => {
    it("should create a property wish successfully", async () => {
      const wish = await createPropertyWish();

      expect(wish).toBeDefined();
      expect(wish._id).toBeDefined();
      expect(wish.user_id.toString()).toBe(owner._id.toString());
      expect(wish.wish_type).toBe("property");
      expect(wish.title).toBe("Looking for an apartment");
      expect(wish.status).toBe("active");
    });

    it("should create a service wish successfully", async () => {
      const wish = await createServiceWish();

      expect(wish.wish_type).toBe("service");
      expect(wish.service_mode).toBe("remote");
      expect(wish.status).toBe("active");
    });

    it("should assign the owner from the userId argument", async () => {
      const wish = await createPropertyWish({}, anotherUser._id);

      expect(wish.user_id.toString()).toBe(anotherUser._id.toString());
    });

    it("should use the default active status", async () => {
      const wish = await createPropertyWish();

      expect(wish.status).toBe("active");
    });

    it("should use an empty description by default", async () => {
      const wish = await createPropertyWish({
        description: undefined,
      });

      expect(wish.description).toBe("");
    });

    it("should trim the title", async () => {
      const wish = await createPropertyWish({
        title: "  Apartment wanted  ",
      });

      expect(wish.title).toBe("Apartment wanted");
    });

    it("should create a wish with a budget", async () => {
      const wish = await createPropertyWish({
        budget: {
          min: {
            amount: 50000,
            currency: "USD",
          },
          max: {
            amount: 100000,
            currency: "USD",
          },
        },
      });

      expect(wish.budget.min.amount).toBe(50000);
      expect(wish.budget.max.amount).toBe(100000);
    });

    it("should create a wish with property purposes", async () => {
      const wish = await createPropertyWish({
        purposes: ["sale", "rent"],
      });

      expect(wish.purposes).toEqual(["sale", "rent"]);
    });

    it("should create a wish with amenities", async () => {
      const wish = await createPropertyWish({
        amenities: [property.amenity._id],
      });

      expect(wish.amenities).toHaveLength(1);
      expect(wish.amenities[0].toString()).toBe(
        property.amenity._id.toString(),
      );
    });

    it("should create a wish with specifications", async () => {
      const specifications = {
        bedrooms: 3,
        bathrooms: 2,
        furnished: true,
      };

      const wish = await createPropertyWish({
        specifications,
      });

      expect(wish.specifications).toEqual(specifications);
    });

    it("should create a property wish with a city location", async () => {
      const wish = await createPropertyWish({
        location: [
          {
            area_type: "city",
            area_id: geography.city._id,
          },
        ],
      });

      expect(wish.location).toHaveLength(1);
      expect(wish.location[0].area_type).toBe("city");
    });

    it("should create a property wish with a region location", async () => {
      const wish = await createPropertyWish({
        location: [
          {
            area_type: "region",
            area_id: geography.region._id,
          },
        ],
      });

      expect(wish.location[0].area_type).toBe("region");
    });

    it("should allow multiple regions in the same city", async () => {
      const wish = await createPropertyWish({
        location: [
          {
            area_type: "region",
            area_id: geography.region._id,
          },
          {
            area_type: "region",
            area_id: geography.secondRegion._id,
          },
        ],
      });

      expect(wish.location).toHaveLength(2);
    });

    it("should reject an invalid wish type", async () => {
      await expectAppError(
        createWish(owner._id, {
          wish_type: "vehicle",
        }),
        "INVALID_WISH_TYPE",
        400,
      );
    });

    it("should reject a missing wish type", async () => {
      await expectAppError(
        createWish(owner._id, {
          title: "Missing type",
        }),
        "INVALID_WISH_TYPE",
        400,
      );
    });

    it("should reject an invalid user id", async () => {
      await expectAppError(
        createWish("invalid-user-id", propertyWishData(property)),
        "INVALID_REFERENCE",
        400,
      );
    });

    it("should reject a non-existing user", async () => {
      await expectAppError(
        createWish(new mongoose.Types.ObjectId(), propertyWishData(property)),
        "NOT_FOUND",
        404,
      );
    });

    it("should reject null wish data", async () => {
      await expectAppError(
        createWish(owner._id, null),
        "INVALID_WISH_DATA",
        400,
      );
    });

    it("should reject array wish data", async () => {
      await expectAppError(createWish(owner._id, []), "INVALID_WISH_DATA", 400);
    });

    it("should reject Map wish data", async () => {
      await expectAppError(
        createWish(owner._id, new Map([["title", "Apartment"]])),
        "INVALID_WISH_DATA",
        400,
      );
    });

    it.each(["user_id", "expires_at", "renewal_count", "renewed_at"])(
      "should reject unsupported field: %s",
      async (field) => {
        await expectAppError(
          createWish(owner._id, {
            ...propertyWishData(property),
            [field]:
              field === "user_id"
                ? anotherUser._id
                : field === "expires_at"
                  ? new Date()
                  : 1,
          }),
          "INVALID_WISH_FIELDS",
          400,
        );
      },
    );

    it("should reject a missing category", async () => {
      await expectAppError(
        createWish(owner._id, {
          ...propertyWishData(property),
          category_id: undefined,
        }),
        "INVALID_REFERENCE",
        400,
      );
    });

    it("should reject an invalid category id", async () => {
      await expectAppError(
        createWish(owner._id, {
          ...propertyWishData(property),
          category_id: "invalid",
        }),
        "INVALID_REFERENCE",
        400,
      );
    });

    it("should reject a missing classification", async () => {
      await expectAppError(
        createWish(owner._id, {
          ...propertyWishData(property),
          classification_id: undefined,
        }),
        "INVALID_REFERENCE",
        400,
      );
    });

    it("should reject a non-existing category", async () => {
      await expectAppError(
        createWish(owner._id, {
          ...propertyWishData(property),
          category_id: new mongoose.Types.ObjectId(),
        }),
        "NOT_FOUND",
        404,
      );
    });

    it("should reject a non-existing classification", async () => {
      await expectAppError(
        createWish(owner._id, {
          ...propertyWishData(property),
          classification_id: new mongoose.Types.ObjectId(),
        }),
        "NOT_FOUND",
        404,
      );
    });

    it("should reject an inactive category", async () => {
      const inactive = await PropertyCategory.create({
        name: createLocalizedName("Inactive Category"),
        slug: createSlug("inactive-category"),
        is_active: false,
      });

      try {
        await expectAppError(
          createWish(owner._id, {
            ...propertyWishData(property),
            category_id: inactive._id,
          }),
          "INACTIVE_REFERENCE",
          400,
        );
      } finally {
        await PropertyCategory.deleteOne({ _id: inactive._id });
      }
    });

    it("should reject an inactive classification", async () => {
      const inactive = await PropertyClassification.create({
        name: createLocalizedName("Inactive Classification"),
        slug: createSlug("inactive-classification"),
        category_id: property.category._id,
        is_active: false,
      });

      try {
        await expectAppError(
          createWish(owner._id, {
            ...propertyWishData(property),
            classification_id: inactive._id,
          }),
          "INACTIVE_REFERENCE",
          400,
        );
      } finally {
        await PropertyClassification.deleteOne({
          _id: inactive._id,
        });
      }
    });

    it("should reject a classification from another category", async () => {
      await expectAppError(
        createWish(owner._id, {
          ...propertyWishData(property),
          classification_id: property.secondClassification._id,
        }),
        "WISH_CLASSIFICATION_MISMATCH",
        400,
      );
    });

    it("should reject duplicate amenities", async () => {
      await expectAppError(
        createWish(owner._id, {
          ...propertyWishData(property),
          amenities: [property.amenity._id, property.amenity._id],
        }),
        "DUPLICATE_REFERENCE",
        400,
      );
    });

    it("should reject a non-existing amenity", async () => {
      await expectAppError(
        createWish(owner._id, {
          ...propertyWishData(property),
          amenities: [new mongoose.Types.ObjectId()],
        }),
        "NOT_FOUND",
        404,
      );
    });

    it("should reject an inactive amenity", async () => {
      await setActive(PropertyAmenity, property.amenity._id, false);

      try {
        await expectAppError(
          createWish(owner._id, {
            ...propertyWishData(property),
            amenities: [property.amenity._id],
          }),
          "INACTIVE_REFERENCE",
          400,
        );
      } finally {
        await setActive(PropertyAmenity, property.amenity._id, true);
      }
    });

    it("should reject a non-array amenities value", async () => {
      await expectAppError(
        createWish(owner._id, {
          ...propertyWishData(property),
          amenities: "invalid",
        }),
        "INVALID_WISH_ARRAY",
        400,
      );
    });

    it("should reject amenities for service wishes", async () => {
      await expect(
        createServiceWish({
          amenities: [property.amenity._id],
        }),
      ).rejects.toThrow();
    });

    it("should reject an invalid geographic area", async () => {
      await expect(
        createPropertyWish({
          location: [
            {
              area_type: "city",
              area_id: new mongoose.Types.ObjectId(),
            },
          ],
        }),
      ).rejects.toThrow();
    });

    it("should reject an invalid geographic area type", async () => {
      await expect(
        createPropertyWish({
          location: [
            {
              area_type: "country",
              area_id: geography.country._id,
            },
          ],
        }),
      ).rejects.toThrow();
    });

    it("should reject duplicate geographic areas", async () => {
      await expect(
        createPropertyWish({
          location: [
            {
              area_type: "city",
              area_id: geography.city._id,
            },
            {
              area_type: "city",
              area_id: geography.city._id,
            },
          ],
        }),
      ).rejects.toThrow();
    });

    it("should reject selecting a city with one of its regions", async () => {
      await expect(
        createPropertyWish({
          location: [
            {
              area_type: "city",
              area_id: geography.city._id,
            },
            {
              area_type: "region",
              area_id: geography.region._id,
            },
          ],
        }),
      ).rejects.toThrow();
    });

    it("should accept regions from different cities", async () => {
      const wish = await createPropertyWish({
        location: [
          {
            area_type: "region",
            area_id: geography.region._id,
          },
          {
            area_type: "region",
            area_id: geography.thirdRegion._id,
          },
        ],
      });

      expect(wish.location).toHaveLength(2);
    });

    it("should require location for at_customer_location service mode", async () => {
      await expect(
        createServiceWish({
          service_mode: "at_customer_location",
        }),
      ).rejects.toThrow();
    });

    it("should require location for at_provider_location service mode", async () => {
      await expect(
        createServiceWish({
          service_mode: "at_provider_location",
        }),
      ).rejects.toThrow();
    });

    it("should allow remote service wishes without location", async () => {
      const wish = await createServiceWish({
        service_mode: "remote",
      });

      expect(wish.location).toHaveLength(0);
    });

    it("should reject invalid service mode", async () => {
      await expect(
        createServiceWish({
          service_mode: "hybrid",
        }),
      ).rejects.toThrow();
    });

    it("should reject property-specific fields in service wishes", async () => {
      await expect(
        createServiceWish({
          purposes: ["sale"],
        }),
      ).rejects.toThrow();
    });

    it("should reject an invalid budget currency range", async () => {
      await expect(
        createPropertyWish({
          budget: {
            min: {
              amount: 100,
              currency: "USD",
            },
            max: {
              amount: 200,
              currency: "LBP",
            },
          },
        }),
      ).rejects.toThrow();
    });

    it("should reject a maximum budget lower than minimum", async () => {
      await expect(
        createPropertyWish({
          budget: {
            min: {
              amount: 200,
              currency: "USD",
            },
            max: {
              amount: 100,
              currency: "USD",
            },
          },
        }),
      ).rejects.toThrow();
    });

    it("should assign an expiration date one calendar month after creation", async () => {
      const wish = await saveWish(propertyWishData(property));

      const expectedDate = calculateWishExpirationDate(wish.createdAt);

      expect(wish.expires_at).toBeInstanceOf(Date);
      expect(wish.expires_at.getTime()).toBeGreaterThan(
        wish.createdAt.getTime(),
      );

      expect(wish.expires_at.getFullYear()).toBe(expectedDate.getFullYear());
      expect(wish.expires_at.getMonth()).toBe(expectedDate.getMonth());
      expect(wish.expires_at.getDate()).toBe(expectedDate.getDate());
    });
  });

  // ===================================================
  // UPDATE WISH
  // تعديل رغبة
  // ===================================================

  describe("updateWish", () => {
    it("should update the title", async () => {
      const wish = await createPropertyWish();

      const updated = await updateWish(wish._id, owner._id, {
        title: "Updated apartment request",
      });

      expect(updated.title).toBe("Updated apartment request");
    });

    it("should update the description", async () => {
      const wish = await createPropertyWish();

      const updated = await updateWish(wish._id, owner._id, {
        description: "Updated description",
      });

      expect(updated.description).toBe("Updated description");
    });

    it("should update the budget", async () => {
      const wish = await createPropertyWish();

      const updated = await updateWish(wish._id, owner._id, {
        budget: {
          min: {
            amount: 1000,
            currency: "USD",
          },
          max: {
            amount: 2000,
            currency: "USD",
          },
        },
      });

      expect(updated.budget.min.amount).toBe(1000);
      expect(updated.budget.max.amount).toBe(2000);
    });

    it("should reject a budget with different currencies", async () => {
      const wish = await createPropertyWish();

      await expect(
        updateWish(wish._id, owner._id, {
          budget: {
            min: { amount: 1000, currency: "USD" },
            max: { amount: 2000, currency: "LBP" },
          },
        }),
      ).rejects.toThrow();
    });

    it("should reject a budget with maximum lower than minimum", async () => {
      const wish = await createPropertyWish();

      await expect(
        updateWish(wish._id, owner._id, {
          budget: {
            min: { amount: 2000, currency: "USD" },
            max: { amount: 1000, currency: "USD" },
          },
        }),
      ).rejects.toThrow();
    });

    it("should update property purposes", async () => {
      const wish = await createPropertyWish({
        purposes: ["sale"],
      });

      const updated = await updateWish(wish._id, owner._id, {
        purposes: ["rent", "investment"],
      });

      expect(updated.purposes).toEqual(["rent", "investment"]);
    });

    it("should reject unsupported property purposes when updating", async () => {
      const wish = await createPropertyWish({
        purposes: ["sale"],
      });

      await expect(
        updateWish(wish._id, owner._id, {
          purposes: ["auction"],
        }),
      ).rejects.toThrow();
    });

    it("should update specifications", async () => {
      const wish = await createPropertyWish();

      const specifications = {
        bedrooms: 4,
        bathrooms: 3,
      };

      const updated = await updateWish(wish._id, owner._id, {
        specifications,
      });

      expect(updated.specifications).toEqual(specifications);
    });

    it.each([
      ["null", null],
      ["array", ["bedrooms", 3]],
      ["Date", new Date()],
      ["ObjectId", new mongoose.Types.ObjectId()],
      ["Map", new Map([["bedrooms", 3]])],
    ])("should reject %s specifications", async (_, specifications) => {
      const wish = await createPropertyWish();

      await expect(
        updateWish(wish._id, owner._id, { specifications }),
      ).rejects.toThrow();
    });

    it("should update the category and classification together", async () => {
      const wish = await createPropertyWish();

      const updated = await updateWish(wish._id, owner._id, {
        category_id: property.secondCategory._id,
        classification_id: property.secondClassification._id,
      });

      expect(updated.category_id.toString()).toBe(
        property.secondCategory._id.toString(),
      );

      expect(updated.classification_id.toString()).toBe(
        property.secondClassification._id.toString(),
      );
    });

    it("should reject a classification that does not belong to the category", async () => {
      const wish = await createPropertyWish();

      await expectAppError(
        updateWish(wish._id, owner._id, {
          category_id: property.secondCategory._id,
        }),
        "WISH_CLASSIFICATION_MISMATCH",
        400,
      );
    });

    it("should reject an inactive category when changing taxonomy", async () => {
      const wish = await createPropertyWish();

      await setActive(PropertyCategory, property.secondCategory._id, false);

      try {
        await expectAppError(
          updateWish(wish._id, owner._id, {
            category_id: property.secondCategory._id,
            classification_id: property.secondClassification._id,
          }),
          "INACTIVE_REFERENCE",
          400,
        );
      } finally {
        await setActive(PropertyCategory, property.secondCategory._id, true);
      }
    });

    it("should not revalidate unchanged inactive taxonomy references", async () => {
      const wish = await createPropertyWish();

      await setActive(PropertyCategory, property.category._id, false);

      try {
        const updated = await updateWish(wish._id, owner._id, {
          title: "Updated while category is inactive",
        });

        expect(updated.title).toBe("Updated while category is inactive");
      } finally {
        await setActive(PropertyCategory, property.category._id, true);
      }
    });

    it("should update the location", async () => {
      const wish = await createPropertyWish();

      const updated = await updateWish(wish._id, owner._id, {
        location: [
          {
            area_type: "city",
            area_id: geography.city._id,
          },
        ],
      });

      expect(updated.location).toHaveLength(1);
      expect(updated.location[0].area_type).toBe("city");
    });

    it("should reject a non-existing geographic area when updating location", async () => {
      const wish = await createPropertyWish();

      await expect(
        updateWish(wish._id, owner._id, {
          location: [
            {
              area_type: "city",
              area_id: new mongoose.Types.ObjectId(),
            },
          ],
        }),
      ).rejects.toThrow();
    });

    it("should update the service mode", async () => {
      const wish = await createServiceWish({
        service_mode: "remote",
      });

      const updated = await updateWish(wish._id, owner._id, {
        service_mode: "at_customer_location",
        location: [
          {
            area_type: "city",
            area_id: geography.city._id,
          },
        ],
      });

      expect(updated.service_mode).toBe("at_customer_location");
    });

    it("should reject a service mode requiring location when location is empty", async () => {
      const wish = await createServiceWish();

      await expect(
        updateWish(wish._id, owner._id, {
          service_mode: "at_customer_location",
        }),
      ).rejects.toThrow();
    });

    it("should add an amenity", async () => {
      const wish = await createPropertyWish({
        amenities: [property.amenity._id],
      });

      const updated = await updateWish(wish._id, owner._id, {
        amenities: [property.amenity._id, property.secondAmenity._id],
      });

      expect(updated.amenities).toHaveLength(2);
    });

    it("should remove an amenity", async () => {
      const wish = await createPropertyWish({
        amenities: [property.amenity._id, property.secondAmenity._id],
      });

      const updated = await updateWish(wish._id, owner._id, {
        amenities: [property.amenity._id],
      });

      expect(updated.amenities).toHaveLength(1);
    });

    it("should not revalidate previously selected inactive amenities", async () => {
      const wish = await createPropertyWish({
        amenities: [property.amenity._id],
      });

      await setActive(PropertyAmenity, property.amenity._id, false);

      try {
        const updated = await updateWish(wish._id, owner._id, {
          amenities: [property.amenity._id],
        });

        expect(updated.amenities).toHaveLength(1);
      } finally {
        await setActive(PropertyAmenity, property.amenity._id, true);
      }
    });

    it("should reject a newly added inactive amenity", async () => {
      const wish = await createPropertyWish();

      await setActive(PropertyAmenity, property.secondAmenity._id, false);

      try {
        await expectAppError(
          updateWish(wish._id, owner._id, {
            amenities: [property.secondAmenity._id],
          }),
          "INACTIVE_REFERENCE",
          400,
        );
      } finally {
        await setActive(PropertyAmenity, property.secondAmenity._id, true);
      }
    });

    it("should reject duplicate amenities", async () => {
      const wish = await createPropertyWish();

      await expectAppError(
        updateWish(wish._id, owner._id, {
          amenities: [property.amenity._id, property.amenity._id],
        }),
        "DUPLICATE_REFERENCE",
        400,
      );
    });

    it("should reject amenities for service wishes", async () => {
      const wish = await createServiceWish();

      await expectAppError(
        updateWish(wish._id, owner._id, {
          amenities: [],
        }),
        "INVALID_WISH_FIELDS",
        400,
      );
    });

    it("should not allow changing user_id", async () => {
      const wish = await createPropertyWish();

      await expectAppError(
        updateWish(wish._id, owner._id, {
          user_id: anotherUser._id,
        }),
        "INVALID_WISH_FIELDS",
        400,
      );
    });

    it("should not allow changing wish_type", async () => {
      const wish = await createPropertyWish();

      await expectAppError(
        updateWish(wish._id, owner._id, {
          wish_type: "service",
        }),
        "INVALID_WISH_FIELDS",
        400,
      );
    });

    it("should not allow changing status through updateWish", async () => {
      const wish = await createPropertyWish();

      await expectAppError(
        updateWish(wish._id, owner._id, {
          status: "paused",
        }),
        "INVALID_WISH_FIELDS",
        400,
      );
    });

    it.each(["expires_at", "renewal_count", "renewed_at"])(
      "should not allow changing %s",
      async (field) => {
        const wish = await createPropertyWish();

        await expectAppError(
          updateWish(wish._id, owner._id, {
            [field]:
              field === "expires_at" || field === "renewed_at" ? new Date() : 1,
          }),
          "INVALID_WISH_FIELDS",
          400,
        );
      },
    );

    it("should reject unsupported update fields", async () => {
      const wish = await createPropertyWish();

      await expectAppError(
        updateWish(wish._id, owner._id, {
          random_field: true,
        }),
        "INVALID_WISH_FIELDS",
        400,
      );
    });

    it("should reject updates from another user", async () => {
      const wish = await createPropertyWish();

      await expectAppError(
        updateWish(wish._id, anotherUser._id, {
          title: "Unauthorized update",
        }),
        "FORBIDDEN",
        403,
      );
    });

    it("should reject a non-existing wish", async () => {
      await expectAppError(
        updateWish(new mongoose.Types.ObjectId(), owner._id, {
          title: "Not found",
        }),
        "NOT_FOUND",
        404,
      );
    });

    it("should reject an invalid wish id", async () => {
      await expectAppError(
        updateWish("invalid-id", owner._id, {
          title: "Invalid ID",
        }),
        "INVALID_REFERENCE",
        400,
      );
    });

    it("should return the wish without changes for an empty update", async () => {
      const wish = await createPropertyWish();

      const updated = await updateWish(wish._id, owner._id, {});

      expect(updated._id.toString()).toBe(wish._id.toString());
      expect(updated.title).toBe(wish.title);
    });

    it("should reject null update data", async () => {
      const wish = await createPropertyWish();

      await expectAppError(
        updateWish(wish._id, owner._id, null),
        "INVALID_WISH_DATA",
        400,
      );
    });
  });

  // ===================================================
  // UPDATE WISH STATUS
  // تغيير حالة الرغبة
  // ===================================================

  describe("updateWishStatus", () => {
    it("should change active to paused", async () => {
      const wish = await createPropertyWish();

      const updated = await updateWishStatus(wish._id, owner._id, "paused");

      expect(updated.status).toBe("paused");
    });

    it("should change active to fulfilled", async () => {
      const wish = await createPropertyWish();

      const updated = await updateWishStatus(wish._id, owner._id, "fulfilled");

      expect(updated.status).toBe("fulfilled");
    });

    it("should change active to cancelled", async () => {
      const wish = await createPropertyWish();

      const updated = await updateWishStatus(wish._id, owner._id, "cancelled");

      expect(updated.status).toBe("cancelled");
    });

    it("should reactivate a paused wish", async () => {
      const wish = await createPropertyWish();

      await updateWishStatus(wish._id, owner._id, "paused");

      const updated = await updateWishStatus(wish._id, owner._id, "active");

      expect(updated.status).toBe("active");
    });

    it("should allow paused to fulfilled", async () => {
      const wish = await createPropertyWish();

      await updateWishStatus(wish._id, owner._id, "paused");

      const updated = await updateWishStatus(wish._id, owner._id, "fulfilled");

      expect(updated.status).toBe("fulfilled");
    });

    it("should allow paused to cancelled", async () => {
      const wish = await createPropertyWish();

      await updateWishStatus(wish._id, owner._id, "paused");

      const updated = await updateWishStatus(wish._id, owner._id, "cancelled");

      expect(updated.status).toBe("cancelled");
    });

    it("should return the wish when the requested status is unchanged", async () => {
      const wish = await createPropertyWish();

      const updated = await updateWishStatus(wish._id, owner._id, "active");

      expect(updated.status).toBe("active");
    });

    it("should reject an invalid status", async () => {
      const wish = await createPropertyWish();

      await expectAppError(
        updateWishStatus(wish._id, owner._id, "deleted"),
        "INVALID_WISH_STATUS",
        400,
      );
    });

    it("should reject system-managed expired status", async () => {
      const wish = await createPropertyWish();

      await expectAppError(
        updateWishStatus(wish._id, owner._id, "expired"),
        "SYSTEM_MANAGED_STATUS",
        400,
      );
    });

    it("should reject reactivating a fulfilled wish", async () => {
      const wish = await createPropertyWish();

      await updateWishStatus(wish._id, owner._id, "fulfilled");

      await expectAppError(
        updateWishStatus(wish._id, owner._id, "active"),
        "INVALID_STATUS_TRANSITION",
        400,
      );
    });

    it("should reject reactivating a cancelled wish", async () => {
      const wish = await createPropertyWish();

      await updateWishStatus(wish._id, owner._id, "cancelled");

      await expectAppError(
        updateWishStatus(wish._id, owner._id, "active"),
        "INVALID_STATUS_TRANSITION",
        400,
      );
    });

    it("should reject pausing a fulfilled wish", async () => {
      const wish = await createPropertyWish();

      await updateWishStatus(wish._id, owner._id, "fulfilled");

      await expectAppError(
        updateWishStatus(wish._id, owner._id, "paused"),
        "INVALID_STATUS_TRANSITION",
        400,
      );
    });

    it("should reject cancelling an already fulfilled wish", async () => {
      const wish = await createPropertyWish();

      await updateWishStatus(wish._id, owner._id, "fulfilled");

      await expectAppError(
        updateWishStatus(wish._id, owner._id, "cancelled"),
        "INVALID_STATUS_TRANSITION",
        400,
      );
    });

    it("should reject reactivating a paused wish after expiration", async () => {
      const wish = await createPropertyWish({
        expires_at: new Date(Date.now() - 1000),
      });

      await updateWishStatus(wish._id, owner._id, "paused");

      await expectAppError(
        updateWishStatus(wish._id, owner._id, "active"),
        "WISH_EXPIRED",
        400,
      );
    });

    it("should reject status changes by another user", async () => {
      const wish = await createPropertyWish();

      await expectAppError(
        updateWishStatus(wish._id, anotherUser._id, "paused"),
        "FORBIDDEN",
        403,
      );
    });

    it("should reject updating a non-existing wish", async () => {
      const nonExistingWishId = new mongoose.Types.ObjectId();

      await expect(
        updateWishStatus(nonExistingWishId, owner._id, "paused"),
      ).rejects.toThrow();
    });

    it("should allow only one successful concurrent status transition", async () => {
      const wish = await createPropertyWish();

      const results = await Promise.allSettled([
        updateWishStatus(wish._id, owner._id, "paused"),
        updateWishStatus(wish._id, owner._id, "fulfilled"),
      ]);

      const successfulUpdates = results.filter(
        (result) => result.status === "fulfilled",
      );

      const failedUpdates = results.filter(
        (result) => result.status === "rejected",
      );

      expect(successfulUpdates).toHaveLength(1);
      expect(failedUpdates).toHaveLength(1);

      const updatedWish = await Wish.findById(wish._id);

      expect(["paused", "fulfilled"]).toContain(updatedWish.status);
    });
  });

  // ===================================================
  // RENEW WISH STATUS
  // إعادة تفعيل الرغبة
  // ===================================================

  describe("renewWish", () => {
    it("should renew an expired active wish", async () => {
      const wish = await createPropertyWish({
        expires_at: new Date(Date.now() - 1000),
      });

      const renewed = await renewWish(wish._id, owner._id);

      expect(renewed.status).toBe("active");
      expect(renewed.renewal_count).toBe(1);
      expect(renewed.renewed_at).toBeInstanceOf(Date);
      expect(renewed.expires_at.getTime()).toBeGreaterThan(Date.now());
    });

    it("should renew an expired paused wish", async () => {
      const wish = await createPropertyWish({
        expires_at: new Date(Date.now() - 1000),
      });

      await updateWishStatus(wish._id, owner._id, "paused");

      const renewed = await renewWish(wish._id, owner._id);

      expect(renewed.status).toBe("active");
      expect(renewed.renewal_count).toBe(1);
    });

    it("should renew a wish with expired system status", async () => {
      const wish = await createPropertyWish({
        expires_at: new Date(Date.now() - 1000),
      });

      wish.status = "expired";
      await wish.save();

      const renewed = await renewWish(wish._id, owner._id);

      expect(renewed.status).toBe("active");
      expect(renewed.renewal_count).toBe(1);
    });

    it("should increment renewal_count on every successful renewal", async () => {
      const wish = await createPropertyWish({
        expires_at: new Date(Date.now() - 1000),
        renewal_count: 2,
      });

      const renewed = await renewWish(wish._id, owner._id);

      expect(renewed.renewal_count).toBe(3);
    });

    it("should update renewed_at", async () => {
      const wish = await createPropertyWish({
        expires_at: new Date(Date.now() - 1000),
      });

      const beforeRenewal = Date.now();

      const renewed = await renewWish(wish._id, owner._id);

      expect(renewed.renewed_at.getTime()).toBeGreaterThanOrEqual(
        beforeRenewal,
      );
    });

    it("should reject renewing a wish before expiration", async () => {
      const wish = await createPropertyWish();

      await expectAppError(
        renewWish(wish._id, owner._id),
        "WISH_NOT_EXPIRED",
        400,
      );
    });

    it("should reject renewing a wish without an expiration date", async () => {
      const wish = await createPropertyWish({
        expires_at: undefined,
      });

      await expectAppError(
        renewWish(wish._id, owner._id),
        "WISH_NOT_EXPIRED",
        400,
      );
    });

    it("should reject renewing a fulfilled wish", async () => {
      const wish = await createPropertyWish({
        expires_at: new Date(Date.now() - 1000),
      });

      await updateWishStatus(wish._id, owner._id, "fulfilled");

      await expectAppError(
        renewWish(wish._id, owner._id),
        "WISH_RENEWAL_NOT_ALLOWED",
        400,
      );
    });

    it("should reject renewing a cancelled wish", async () => {
      const wish = await createPropertyWish({
        expires_at: new Date(Date.now() - 1000),
      });

      await updateWishStatus(wish._id, owner._id, "cancelled");

      await expectAppError(
        renewWish(wish._id, owner._id),
        "WISH_RENEWAL_NOT_ALLOWED",
        400,
      );
    });

    it("should reject renewal by another user", async () => {
      const wish = await createPropertyWish({
        expires_at: new Date(Date.now() - 1000),
      });

      await expectAppError(
        renewWish(wish._id, anotherUser._id),
        "FORBIDDEN",
        403,
      );
    });

    it("should reject renewal with an invalid wish ID", async () => {
      await expectAppError(
        renewWish("invalid-id", owner._id),
        "INVALID_REFERENCE",
        400,
      );
    });

    it("should allow only one successful renewal from concurrent requests", async () => {
      const wish = await createPropertyWish({
        expires_at: new Date(Date.now() - 1000),
      });

      const results = await Promise.allSettled([
        renewWish(wish._id, owner._id),
        renewWish(wish._id, owner._id),
      ]);

      const successfulRenewals = results.filter(
        (result) => result.status === "fulfilled",
      );

      expect(successfulRenewals).toHaveLength(1);

      const updatedWish = await Wish.findById(wish._id);

      expect(updatedWish.renewal_count).toBe(1);
      expect(updatedWish.status).toBe("active");
    });

    it("should calculate the new expiration date from the renewal date", async () => {
      const wish = await createPropertyWish({
        expires_at: new Date(Date.now() - 24 * 60 * 60 * 1000),
      });

      const renewed = await renewWish(wish._id, owner._id);

      const expectedExpirationDate = calculateWishExpirationDate(
        renewed.renewed_at,
      );

      expect(renewed.expires_at.getTime()).toBe(
        expectedExpirationDate.getTime(),
      );
    });

    it("should reject renewing a non-existing wish", async () => {
      const nonExistingWishId = new mongoose.Types.ObjectId();

      await expect(renewWish(nonExistingWishId, owner._id)).rejects.toThrow();
    });
  });
  // ===================================================
  // Expire Wishes
  // إنهاء صلاحية الرغبات
  // ===================================================

  describe("expireWishes", () => {
    it("should expire active wishes whose expiration date has passed", async () => {
      const wish = await createPropertyWish({
        expires_at: new Date(Date.now() - 1000),
      });

      const expectedCount = await Wish.countDocuments({
        status: { $in: ["active", "paused"] },
        expires_at: { $lte: new Date() },
      });

      const result = await expireWishes();

      const updatedWish = await Wish.findById(wish._id);

      expect(updatedWish.status).toBe("expired");
      expect(result.expiredCount).toBe(expectedCount);
      expect(result.expiredCount).toBeGreaterThanOrEqual(1);
    });

    it("should expire paused wishes whose expiration date has passed", async () => {
      const wish = await createPropertyWish({
        expires_at: new Date(Date.now() - 1000),
      });

      await updateWishStatus(wish._id, owner._id, "paused");

      const result = await expireWishes();

      const updatedWish = await Wish.findById(wish._id);

      expect(updatedWish.status).toBe("expired");
      expect(result.expiredCount).toBe(1);
    });

    it("should not expire wishes whose expiration date is in the future", async () => {
      const wish = await createPropertyWish();

      const result = await expireWishes();

      const unchangedWish = await Wish.findById(wish._id);

      expect(unchangedWish.status).toBe("active");
      expect(result.expiredCount).toBe(0);
    });

    it("should not change fulfilled wishes", async () => {
      const wish = await createPropertyWish({
        expires_at: new Date(Date.now() - 1000),
      });

      await updateWishStatus(wish._id, owner._id, "fulfilled");

      const result = await expireWishes();

      const unchangedWish = await Wish.findById(wish._id);

      expect(unchangedWish.status).toBe("fulfilled");
      expect(result.expiredCount).toBe(0);
    });

    it("should not change cancelled wishes", async () => {
      const wish = await createPropertyWish({
        expires_at: new Date(Date.now() - 1000),
      });

      await updateWishStatus(wish._id, owner._id, "cancelled");

      const result = await expireWishes();

      const unchangedWish = await Wish.findById(wish._id);

      expect(unchangedWish.status).toBe("cancelled");
      expect(result.expiredCount).toBe(0);
    });

    it("should expire multiple wishes and return the correct count", async () => {
      const activeWish = await createPropertyWish({
        expires_at: new Date(Date.now() - 1000),
      });

      const pausedWish = await createPropertyWish({
        expires_at: new Date(Date.now() - 1000),
      });

      await updateWishStatus(pausedWish._id, owner._id, "paused");

      await createPropertyWish();

      const result = await expireWishes();

      expect(result.expiredCount).toBe(2);

      const updatedActiveWish = await Wish.findById(activeWish._id);
      const updatedPausedWish = await Wish.findById(pausedWish._id);

      expect(updatedActiveWish.status).toBe("expired");
      expect(updatedPausedWish.status).toBe("expired");
    });

    it("should return zero when no wishes need expiration", async () => {
      const result = await expireWishes();

      expect(result.expiredCount).toBe(0);
    });

    it("should not expire a wish that has already been renewed", async () => {
      const wish = await createPropertyWish({
        expires_at: new Date(Date.now() - 24 * 60 * 60 * 1000),
      });

      const renewedWish = await renewWish(wish._id, owner._id);

      const result = await expireWishes();

      const updatedWish = await Wish.findById(wish._id);

      expect(result.expiredCount).toBe(0);
      expect(updatedWish.status).toBe("active");
      expect(updatedWish.expires_at.getTime()).toBe(
        renewedWish.expires_at.getTime(),
      );
    });
  });

  // ===================================================
  // GET WISH BY ID
  // جلب رغبة بالمعرّف
  // ===================================================

  describe("getWishById", () => {
    it("should return an active wish to its owner", async () => {
      const wish = await createPropertyWish();

      const result = await getWishById(wish._id, owner._id);

      expect(result._id.toString()).toBe(wish._id.toString());
    });

    it("should return an active wish to another requester", async () => {
      const wish = await createPropertyWish();

      const result = await getWishById(wish._id, anotherUser._id);

      expect(result._id.toString()).toBe(wish._id.toString());
    });

    it("should return an active wish without requester id", async () => {
      const wish = await createPropertyWish();

      const result = await getWishById(wish._id);

      expect(result._id.toString()).toBe(wish._id.toString());
    });

    it("should hide paused wishes from other users", async () => {
      const wish = await createPropertyWish();

      await updateWishStatus(wish._id, owner._id, "paused");

      await expectAppError(
        getWishById(wish._id, anotherUser._id),
        "NOT_FOUND",
        404,
      );
    });

    it("should allow the owner to view paused wishes", async () => {
      const wish = await createPropertyWish();

      await updateWishStatus(wish._id, owner._id, "paused");

      const result = await getWishById(wish._id, owner._id);

      expect(result.status).toBe("paused");
    });

    it.each(["fulfilled", "cancelled"])(
      "should allow the owner to view %s wishes",
      async (status) => {
        const wish = await createPropertyWish();

        await updateWishStatus(wish._id, owner._id, status);

        const result = await getWishById(wish._id, owner._id);

        expect(result.status).toBe(status);
      },
    );

    it("should hide fulfilled wishes from other users", async () => {
      const wish = await createPropertyWish();

      await updateWishStatus(wish._id, owner._id, "fulfilled");

      await expectAppError(
        getWishById(wish._id, anotherUser._id),
        "NOT_FOUND",
        404,
      );
    });

    it("should hide cancelled wishes from other users", async () => {
      const wish = await createPropertyWish();

      await updateWishStatus(wish._id, owner._id, "cancelled");

      await expectAppError(
        getWishById(wish._id, anotherUser._id),
        "NOT_FOUND",
        404,
      );
    });

    it("should hide expired-by-date wishes from other users", async () => {
      const wish = await createPropertyWish({
        expires_at: new Date(Date.now() - 1000),
      });

      await expectAppError(
        getWishById(wish._id, anotherUser._id),
        "NOT_FOUND",
        404,
      );
    });

    it("should allow the owner to view expired-by-date wishes", async () => {
      const wish = await createPropertyWish({
        expires_at: new Date(Date.now() - 1000),
      });

      const result = await getWishById(wish._id, owner._id);

      expect(result._id.toString()).toBe(wish._id.toString());
    });

    it("should reject a non-existing wish", async () => {
      await expectAppError(
        getWishById(new mongoose.Types.ObjectId()),
        "NOT_FOUND",
        404,
      );
    });

    it("should reject an invalid wish id", async () => {
      await expectAppError(getWishById("invalid-id"), "INVALID_REFERENCE", 400);
    });

    it("should hide a wish when its expiration date equals the current time", async () => {
      const fixedDate = new Date("2026-12-25T10:00:00.000Z");

      vi.useFakeTimers();
      vi.setSystemTime(fixedDate);

      try {
        const wish = await createPropertyWish({
          expires_at: fixedDate,
        });

        await expect(
          getWishById(wish._id, anotherUser._id),
        ).rejects.toMatchObject({
          statusCode: 404,
        });
      } finally {
        vi.useRealTimers();
      }
    });
  });

  // ===================================================
  // GET WISHES BY USER
  // جلب رغبات المستخدم
  // ===================================================

  describe("getWishesByUser", () => {
    it("should return all wishes belonging to the user", async () => {
      const first = await createPropertyWish();
      const second = await createPropertyWish();

      const results = await getWishesByUser(owner._id);

      const resultIds = results.map((wish) => wish._id.toString());

      expect(resultIds).toContain(first._id.toString());
      expect(resultIds).toContain(second._id.toString());
    });

    it("should return paused wishes to their owner", async () => {
      const wish = await createPropertyWish();

      await updateWishStatus(wish._id, owner._id, "paused");

      const results = await getWishesByUser(owner._id, {
        status: "paused",
      });

      expect(
        results.some((item) => item._id.toString() === wish._id.toString()),
      ).toBe(true);
    });

    it("should return fulfilled wishes to their owner", async () => {
      const wish = await createPropertyWish();

      await updateWishStatus(wish._id, owner._id, "fulfilled");

      const results = await getWishesByUser(owner._id, {
        status: "fulfilled",
      });

      expect(
        results.some((item) => item._id.toString() === wish._id.toString()),
      ).toBe(true);
    });

    it("should return cancelled wishes to their owner", async () => {
      const wish = await createPropertyWish();

      await updateWishStatus(wish._id, owner._id, "cancelled");

      const results = await getWishesByUser(owner._id, {
        status: "cancelled",
      });

      expect(
        results.some((item) => item._id.toString() === wish._id.toString()),
      ).toBe(true);
    });

    it("should return expired wishes to their owner", async () => {
      const wish = await createPropertyWish({
        expires_at: new Date(Date.now() - 1000),
      });

      wish.status = "expired";
      await wish.save();

      const results = await getWishesByUser(owner._id, {
        status: "expired",
      });

      expect(
        results.some((item) => item._id.toString() === wish._id.toString()),
      ).toBe(true);
    });

    it("should filter by wish type", async () => {
      const propertyWish = await createPropertyWish();
      const serviceWish = await createServiceWish();

      const results = await getWishesByUser(owner._id, {
        wish_type: "property",
      });

      const ids = results.map((wish) => wish._id.toString());

      expect(ids).toContain(propertyWish._id.toString());
      expect(ids).not.toContain(serviceWish._id.toString());
    });

    it("should filter by category", async () => {
      const wish = await createPropertyWish();

      const results = await getWishesByUser(owner._id, {
        category_id: property.category._id,
      });

      expect(
        results.some((item) => item._id.toString() === wish._id.toString()),
      ).toBe(true);
    });

    it("should filter by classification", async () => {
      const wish = await createPropertyWish();

      const results = await getWishesByUser(owner._id, {
        classification_id: property.classification._id,
      });

      expect(
        results.some((item) => item._id.toString() === wish._id.toString()),
      ).toBe(true);
    });

    it("should filter by service mode", async () => {
      const wish = await createServiceWish({
        service_mode: "remote",
      });

      const results = await getWishesByUser(owner._id, {
        service_mode: "remote",
      });

      expect(
        results.some((item) => item._id.toString() === wish._id.toString()),
      ).toBe(true);
    });

    it("should not return another user's wishes", async () => {
      const wish = await createPropertyWish({}, anotherUser._id);

      const results = await getWishesByUser(owner._id);

      expect(
        results.some((item) => item._id.toString() === wish._id.toString()),
      ).toBe(false);
    });

    it("should reject an invalid user id", async () => {
      await expectAppError(
        getWishesByUser("invalid-user-id"),
        "INVALID_REFERENCE",
        400,
      );
    });

    it("should reject a non-existing user", async () => {
      await expectAppError(
        getWishesByUser(new mongoose.Types.ObjectId()),
        "NOT_FOUND",
        404,
      );
    });

    it("should reject an invalid status filter", async () => {
      await expectAppError(
        getWishesByUser(owner._id, {
          status: "deleted",
        }),
        "INVALID_WISH_STATUS",
        400,
      );
    });

    it("should reject an invalid wish type filter", async () => {
      await expectAppError(
        getWishesByUser(owner._id, {
          wish_type: "vehicle",
        }),
        "INVALID_WISH_TYPE",
        400,
      );
    });

    it("should reject unsupported filter fields", async () => {
      await expectAppError(
        getWishesByUser(owner._id, {
          user_id: anotherUser._id,
        }),
        "INVALID_WISH_FIELDS",
        400,
      );
    });

    it("should reject null filters", async () => {
      await expectAppError(
        getWishesByUser(owner._id, null),
        "INVALID_FILTER",
        400,
      );
    });

    it("should reject an invalid service mode filter", async () => {
      await expectAppError(
        getWishesByUser(owner._id, {
          service_mode: "onsite",
        }),
        "INVALID_SERVICE_MODE",
        400,
      );
    });
  });

  // ===================================================
  // GET PUBLIC WISHES
  // البحث العام عن الرغبات
  // ===================================================

  describe("getWishes", () => {
    it("should return active public wishes", async () => {
      const wish = await createPropertyWish();

      const results = await getWishes();

      expect(
        results.some((item) => item._id.toString() === wish._id.toString()),
      ).toBe(true);
    });

    it("should exclude paused wishes", async () => {
      const wish = await createPropertyWish();

      await updateWishStatus(wish._id, owner._id, "paused");

      const results = await getWishes();

      expect(
        results.some((item) => item._id.toString() === wish._id.toString()),
      ).toBe(false);
    });

    it("should exclude fulfilled wishes", async () => {
      const wish = await createPropertyWish();

      await updateWishStatus(wish._id, owner._id, "fulfilled");

      const results = await getWishes();

      expect(
        results.some((item) => item._id.toString() === wish._id.toString()),
      ).toBe(false);
    });

    it("should exclude cancelled wishes", async () => {
      const wish = await createPropertyWish();

      await updateWishStatus(wish._id, owner._id, "cancelled");

      const results = await getWishes();

      expect(
        results.some((item) => item._id.toString() === wish._id.toString()),
      ).toBe(false);
    });

    it("should exclude wishes whose expiration date has passed", async () => {
      const wish = await createPropertyWish({
        expires_at: new Date(Date.now() - 1000),
      });

      const results = await getWishes();

      expect(
        results.some((item) => item._id.toString() === wish._id.toString()),
      ).toBe(false);
    });

    it("should exclude expired status wishes even when expiration date is in the future", async () => {
      const wish = await createPropertyWish({
        expires_at: new Date(Date.now() + 86400000),
      });

      wish.status = "expired";
      await wish.save();

      const results = await getWishes();

      expect(
        results.some((item) => item._id.toString() === wish._id.toString()),
      ).toBe(false);
    });

    it("should include wishes with a future expiration date", async () => {
      const wish = await createPropertyWish({
        expires_at: new Date(Date.now() + 86400000),
      });

      const results = await getWishes();

      expect(
        results.some((item) => item._id.toString() === wish._id.toString()),
      ).toBe(true);
    });

    it("should filter public wishes by type", async () => {
      const propertyWish = await createPropertyWish();
      const serviceWish = await createServiceWish();

      const results = await getWishes({
        wish_type: "property",
      });

      const ids = results.map((wish) => wish._id.toString());

      expect(ids).toContain(propertyWish._id.toString());
      expect(ids).not.toContain(serviceWish._id.toString());
    });

    it("should filter public wishes by category", async () => {
      const wish = await createPropertyWish();

      const results = await getWishes({
        category_id: property.category._id,
      });

      expect(
        results.some((item) => item._id.toString() === wish._id.toString()),
      ).toBe(true);
    });

    it("should filter public wishes by classification", async () => {
      const wish = await createPropertyWish();

      const results = await getWishes({
        classification_id: property.classification._id,
      });

      expect(
        results.some((item) => item._id.toString() === wish._id.toString()),
      ).toBe(true);
    });

    it("should filter public wishes by service mode", async () => {
      const wish = await createServiceWish({
        service_mode: "remote",
      });

      const results = await getWishes({
        service_mode: "remote",
      });

      expect(
        results.some((item) => item._id.toString() === wish._id.toString()),
      ).toBe(true);
    });

    it("should always return active wishes only", async () => {
      const activeWish = await createPropertyWish();
      const pausedWish = await createPropertyWish();

      await updateWishStatus(pausedWish._id, owner._id, "paused");

      const results = await getWishes();

      const ids = results.map((wish) => wish._id.toString());

      expect(ids).toContain(activeWish._id.toString());
      expect(ids).not.toContain(pausedWish._id.toString());

      expect(results.every((wish) => wish.status === "active")).toBe(true);
    });

    it("should reject status as a public filter field", async () => {
      await expectAppError(
        getWishes({
          status: "active",
        }),
        "INVALID_WISH_FIELDS",
        400,
      );
    });

    it("should reject unsupported filter fields", async () => {
      await expectAppError(
        getWishes({
          user_id: owner._id,
        }),
        "INVALID_WISH_FIELDS",
        400,
      );
    });

    it("should reject invalid wish type filters", async () => {
      await expectAppError(
        getWishes({
          wish_type: "vehicle",
        }),
        "INVALID_WISH_TYPE",
        400,
      );
    });

    it("should reject invalid category references", async () => {
      await expectAppError(
        getWishes({
          category_id: "invalid",
        }),
        "INVALID_REFERENCE",
        400,
      );
    });

    it("should reject null filters", async () => {
      await expectAppError(getWishes(null), "INVALID_FILTER", 400);
    });

    it("should return an array", async () => {
      const results = await getWishes();

      expect(Array.isArray(results)).toBe(true);
    });

    it("should exclude wishes when expiration date equals the current time", async () => {
      const fixedDate = new Date("2026-12-25T10:00:00.000Z");

      vi.useFakeTimers();
      vi.setSystemTime(fixedDate);

      try {
        const wish = await createPropertyWish({
          expires_at: fixedDate,
        });

        const results = await getWishes();

        expect(
          results.some((item) => item._id.toString() === wish._id.toString()),
        ).toBe(false);
      } finally {
        vi.useRealTimers();
      }
    });

    it("should return public wishes sorted by creation date descending", async () => {
      const olderWish = await createPropertyWish();
      const newerWish = await createPropertyWish();

      const olderDate = new Date("2026-12-20T10:00:00.000Z");
      const newerDate = new Date("2026-12-24T10:00:00.000Z");

      await Wish.updateOne(
        { _id: olderWish._id },
        { $set: { createdAt: olderDate } },
      );

      await Wish.updateOne(
        { _id: newerWish._id },
        { $set: { createdAt: newerDate } },
      );

      const results = await getWishes();

      const olderIndex = results.findIndex((wish) =>
        wish._id.equals(olderWish._id),
      );

      const newerIndex = results.findIndex((wish) =>
        wish._id.equals(newerWish._id),
      );

      expect(newerIndex).toBeGreaterThanOrEqual(0);
      expect(olderIndex).toBeGreaterThanOrEqual(0);
      expect(newerIndex).toBeLessThan(olderIndex);
    });
  });

  it("should reject invalid service mode filters", async () => {
    await expectAppError(
      getWishes({
        service_mode: "onsite",
      }),
      "INVALID_SERVICE_MODE",
      400,
    );
  });
});
