import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import dns from "node:dns";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { SUPPORTED_LANGUAGES } from "../../models/shared/localization/localization.constants.js";

import Address from "../../models/address/address.model.js";
import Property from "../../models/property/property.model.js";
import PropertyAmenity from "../../models/property/propertyAmenity.model.js";
import PropertyCategory from "../../models/property/propertyCategory.model.js";
import PropertyClassification from "../../models/property/propertyClassification.model.js";

import {
  createProperty as createPropertyService,
  deleteProperty,
  getProperties,
  getPropertyById,
  updateProperty,
} from "./property.service.js";

// -------------------------------------
// Configuration
// الإعدادات
// -------------------------------------

const MONGODB_TEST_URI = process.env.MONGODB_TEST_URI;

const describeIntegration = describe.skipIf(!MONGODB_TEST_URI);

const models = [
  Property,
  PropertyCategory,
  PropertyClassification,
  PropertyAmenity,
  Address,
];

const createdIds = {
  properties: [],
  categories: [],
  classifications: [],
  amenities: [],
  addresses: [],
};

const testPrefix = `property-service-${randomUUID()}`;

// -------------------------------------
// Helpers
// الدوال المساعدة
// -------------------------------------

function createLocalizedName(value) {
  return new Map(
    SUPPORTED_LANGUAGES.map((language) => [language, `${value} ${language}`]),
  );
}

function track(collection, document) {
  createdIds[collection].push(document._id);

  return document;
}

async function createCategory({ active = true, slug = randomUUID() } = {}) {
  const category = await PropertyCategory.create({
    name: createLocalizedName("Residential"),
    slug: `${testPrefix}-${slug}`,
    is_active: active,
  });

  return track("categories", category);
}

async function createClassification(
  categoryId,
  { active = true, slug = randomUUID() } = {},
) {
  const classification = await PropertyClassification.create({
    category_id: categoryId,
    name: createLocalizedName("Apartment"),
    slug: `${testPrefix}-${slug}`,
    is_active: active,
  });

  return track("classifications", classification);
}

async function createAmenity({ active = true, slug = randomUUID() } = {}) {
  const amenity = await PropertyAmenity.create({
    name: createLocalizedName("Parking"),
    slug: `${testPrefix}-${slug}`,
    is_active: active,
  });

  return track("amenities", amenity);
}

async function createAddress() {
  const address = await Address.create({
    floor: "2",
    additionalDetails: "Property service integration test",
  });

  return track("addresses", address);
}

function basePropertyData(overrides = {}) {
  return {
    title: "Integration Test Property",
    category_id: baseCategory._id,
    classification_id: baseClassification._id,
    description: "Property service integration test.",
    purposes: [
      {
        type: "sale",
      },
    ],
    ...overrides,
  };
}

async function createTestProperty(overrides = {}) {
  const property = await createPropertyService(basePropertyData(overrides));

  return track("properties", property);
}

function _expectAppError(error, statusCode, code) {
  expect(error).toMatchObject({
    statusCode,
    code,
  });
}

// -------------------------------------
// Fixtures
// بيانات الاختبار
// -------------------------------------

let baseCategory;
let baseClassification;
let secondCategory;
let secondClassification;
let baseAmenity;
let secondAmenity;
let inactiveAmenity;
let baseAddress;

describeIntegration("Property Service - Integration Tests", () => {
  // -------------------------------------
  // Database Setup
  // إعداد قاعدة البيانات
  // -------------------------------------

  beforeAll(async () => {
    const dnsServers = process.env.MONGODB_DNS_SERVERS;

    if (dnsServers) {
      dns.setServers(dnsServers.split(",").map((server) => server.trim()));
    }

    if (
      !MONGODB_TEST_URI.startsWith("mongodb://") &&
      !MONGODB_TEST_URI.startsWith("mongodb+srv://")
    ) {
      throw new Error("Invalid MONGODB_TEST_URI.");
    }

    await mongoose.connect(MONGODB_TEST_URI, {
      serverSelectionTimeoutMS: 10000,
      connectTimeoutMS: 10000,
    });

    await Promise.all(models.map((model) => model.init()));

    // Active category and classification.
    baseCategory = await createCategory();

    baseClassification = await createClassification(baseCategory._id);

    // A second valid taxonomy pair.
    secondCategory = await createCategory();

    secondClassification = await createClassification(secondCategory._id);

    // Amenities.
    baseAmenity = await createAmenity();
    secondAmenity = await createAmenity();
    inactiveAmenity = await createAmenity({
      active: false,
    });

    // Address.
    baseAddress = await createAddress();
  }, 30000);

  // -------------------------------------
  // Database Cleanup
  // تنظيف قاعدة البيانات
  // -------------------------------------

  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      await Promise.all([
        Property.deleteMany({
          _id: { $in: createdIds.properties },
        }),

        PropertyCategory.deleteMany({
          _id: { $in: createdIds.categories },
        }),

        PropertyClassification.deleteMany({
          _id: { $in: createdIds.classifications },
        }),

        PropertyAmenity.deleteMany({
          _id: { $in: createdIds.amenities },
        }),

        Address.deleteMany({
          _id: { $in: createdIds.addresses },
        }),
      ]);
    }

    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  }, 30000);

  // =====================================
  // CREATE PROPERTY
  // إنشاء العقار
  // =====================================

  describe("createProperty", () => {
    it("creates a valid property", async () => {
      const property = await createTestProperty();

      expect(property).toBeInstanceOf(Property);
      expect(property.title).toBe("Integration Test Property");

      expect(property.category_id.toString()).toBe(baseCategory._id.toString());

      expect(property.classification_id.toString()).toBe(
        baseClassification._id.toString(),
      );

      expect(property.purposes).toHaveLength(1);
      expect(property.purposes[0].type).toBe("sale");
    });

    it("uses the default availability", async () => {
      const property = await createTestProperty();

      expect(property.currentAvailability).toBe("available");
    });

    it("uses an empty amenities array by default", async () => {
      const property = await createTestProperty();

      expect(property.amenities).toEqual([]);
    });

    it("creates a property with active amenities", async () => {
      const property = await createTestProperty({
        amenities: [baseAmenity._id],
      });

      expect(property.amenities).toHaveLength(1);

      expect(property.amenities[0].toString()).toBe(baseAmenity._id.toString());
    });

    it("creates a property with an existing address", async () => {
      const property = await createTestProperty({
        address: baseAddress._id,
      });

      expect(property.address.toString()).toBe(baseAddress._id.toString());
    });

    it("allows a property without an address", async () => {
      const property = await createTestProperty();

      expect(property.address).toBeUndefined();
    });

    it("rejects null property data", async () => {
      await expect(createPropertyService(null)).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_PROPERTY_DATA",
      });
    });

    it("rejects array property data", async () => {
      await expect(createPropertyService([])).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_PROPERTY_DATA",
      });
    });

    it("rejects unsupported property fields", async () => {
      await expect(
        createPropertyService(
          basePropertyData({
            unknownField: "not allowed",
          }),
        ),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_PROPERTY_FIELDS",
      });
    });

    it("rejects a missing category reference", async () => {
      const data = basePropertyData({
        category_id: undefined,
      });

      await expect(createPropertyService(data)).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_REFERENCE",
      });
    });

    it("rejects an invalid category ObjectId", async () => {
      await expect(
        createPropertyService(
          basePropertyData({
            category_id: "invalid-id",
          }),
        ),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_REFERENCE",
      });
    });

    it("rejects a nonexistent category", async () => {
      await expect(
        createPropertyService(
          basePropertyData({
            category_id: new mongoose.Types.ObjectId(),
          }),
        ),
      ).rejects.toMatchObject({
        statusCode: 404,
        code: "NOT_FOUND",
      });
    });

    it("rejects an inactive category", async () => {
      const inactiveCategory = await createCategory({
        active: false,
      });

      await expect(
        createPropertyService(
          basePropertyData({
            category_id: inactiveCategory._id,
          }),
        ),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INACTIVE_REFERENCE",
      });
    });

    it("rejects a missing classification reference", async () => {
      await expect(
        createPropertyService(
          basePropertyData({
            classification_id: undefined,
          }),
        ),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_REFERENCE",
      });
    });

    it("rejects an invalid classification ObjectId", async () => {
      await expect(
        createPropertyService(
          basePropertyData({
            classification_id: "invalid-id",
          }),
        ),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_REFERENCE",
      });
    });

    it("rejects a nonexistent classification", async () => {
      await expect(
        createPropertyService(
          basePropertyData({
            classification_id: new mongoose.Types.ObjectId(),
          }),
        ),
      ).rejects.toMatchObject({
        statusCode: 404,
        code: "NOT_FOUND",
      });
    });

    it("rejects an inactive classification", async () => {
      const inactiveClassification = await createClassification(
        baseCategory._id,
        { active: false },
      );

      await expect(
        createPropertyService(
          basePropertyData({
            classification_id: inactiveClassification._id,
          }),
        ),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INACTIVE_REFERENCE",
      });
    });

    it("rejects a classification belonging to another category", async () => {
      await expect(
        createPropertyService(
          basePropertyData({
            classification_id: secondClassification._id,
          }),
        ),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "PROPERTY_CLASSIFICATION_MISMATCH",
      });
    });

    it("rejects a non-array amenities value", async () => {
      await expect(
        createPropertyService(
          basePropertyData({
            amenities: baseAmenity._id,
          }),
        ),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_PROPERTY_ARRAY",
      });
    });

    it("rejects an invalid amenity ObjectId", async () => {
      await expect(
        createPropertyService(
          basePropertyData({
            amenities: ["invalid-id"],
          }),
        ),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_REFERENCE",
      });
    });

    it("rejects duplicate amenity references", async () => {
      await expect(
        createPropertyService(
          basePropertyData({
            amenities: [baseAmenity._id, baseAmenity._id],
          }),
        ),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "DUPLICATE_REFERENCE",
      });
    });

    it("rejects a nonexistent amenity", async () => {
      await expect(
        createPropertyService(
          basePropertyData({
            amenities: [new mongoose.Types.ObjectId()],
          }),
        ),
      ).rejects.toMatchObject({
        statusCode: 404,
        code: "NOT_FOUND",
      });
    });

    it("rejects an inactive amenity", async () => {
      await expect(
        createPropertyService(
          basePropertyData({
            amenities: [inactiveAmenity._id],
          }),
        ),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INACTIVE_REFERENCE",
      });
    });

    it("rejects an invalid address ObjectId", async () => {
      await expect(
        createPropertyService(
          basePropertyData({
            address: "invalid-id",
          }),
        ),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_REFERENCE",
      });
    });

    it("rejects a nonexistent address", async () => {
      await expect(
        createPropertyService(
          basePropertyData({
            address: new mongoose.Types.ObjectId(),
          }),
        ),
      ).rejects.toMatchObject({
        statusCode: 404,
        code: "NOT_FOUND",
      });
    });

    it("rejects invalid property model data", async () => {
      await expect(
        createPropertyService(
          basePropertyData({
            title: "A",
          }),
        ),
      ).rejects.toBeInstanceOf(mongoose.Error.ValidationError);
    });
  });

  // =====================================
  // UPDATE PROPERTY
  // تحديث العقار
  // =====================================

  describe("updateProperty", () => {
    it("updates ordinary property fields", async () => {
      const property = await createTestProperty();

      const updated = await updateProperty(property._id, {
        title: "Updated Property Title",
        description: "Updated description.",
      });

      expect(updated.title).toBe("Updated Property Title");
      expect(updated.description).toBe("Updated description.");
    });

    it("rejects an invalid property ID", async () => {
      await expect(
        updateProperty("invalid-id", {
          title: "Updated",
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_REFERENCE",
      });
    });

    it("rejects a nonexistent property ID", async () => {
      await expect(
        updateProperty(new mongoose.Types.ObjectId(), {
          title: "Updated",
        }),
      ).rejects.toMatchObject({
        statusCode: 404,
        code: "NOT_FOUND",
      });
    });

    it("rejects null updates", async () => {
      const property = await createTestProperty();

      await expect(updateProperty(property._id, null)).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_PROPERTY_DATA",
      });
    });

    it("rejects array updates", async () => {
      const property = await createTestProperty();

      await expect(updateProperty(property._id, [])).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_PROPERTY_DATA",
      });
    });

    it("rejects unsupported update fields", async () => {
      const property = await createTestProperty();

      await expect(
        updateProperty(property._id, {
          unknownField: true,
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_PROPERTY_FIELDS",
      });
    });

    it("updates the category and classification together", async () => {
      const property = await createTestProperty();

      const updated = await updateProperty(property._id, {
        category_id: secondCategory._id,
        classification_id: secondClassification._id,
      });

      expect(updated.category_id.toString()).toBe(
        secondCategory._id.toString(),
      );

      expect(updated.classification_id.toString()).toBe(
        secondClassification._id.toString(),
      );
    });

    it("rejects changing the category without a matching classification", async () => {
      const property = await createTestProperty();

      await expect(
        updateProperty(property._id, {
          category_id: secondCategory._id,
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "PROPERTY_CLASSIFICATION_MISMATCH",
      });
    });

    it("rejects changing the classification to one from another category", async () => {
      const property = await createTestProperty();

      await expect(
        updateProperty(property._id, {
          classification_id: secondClassification._id,
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "PROPERTY_CLASSIFICATION_MISMATCH",
      });
    });

    it("rejects changing the taxonomy to an inactive category", async () => {
      const property = await createTestProperty();

      const inactiveCategory = await createCategory({
        active: false,
      });

      await expect(
        updateProperty(property._id, {
          category_id: inactiveCategory._id,
          classification_id: secondClassification._id,
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INACTIVE_REFERENCE",
      });
    });

    it("does not revalidate unchanged historical taxonomy during ordinary updates", async () => {
      const category = await createCategory();

      const classification = await createClassification(category._id);

      const property = await createTestProperty({
        category_id: category._id,
        classification_id: classification._id,
      });

      category.is_active = false;
      await category.save();

      classification.is_active = false;
      await classification.save();

      const updated = await updateProperty(property._id, {
        title: "Historical Taxonomy Property",
      });

      expect(updated.title).toBe("Historical Taxonomy Property");

      expect(updated.category_id.toString()).toBe(category._id.toString());

      expect(updated.classification_id.toString()).toBe(
        classification._id.toString(),
      );
    });

    it("adds a new active amenity", async () => {
      const property = await createTestProperty();

      const updated = await updateProperty(property._id, {
        amenities: [baseAmenity._id],
      });

      expect(updated.amenities).toHaveLength(1);

      expect(updated.amenities[0].toString()).toBe(baseAmenity._id.toString());
    });

    it("allows retaining an existing inactive amenity", async () => {
      const retainedAmenity = await createAmenity();

      const property = await createTestProperty({
        amenities: [retainedAmenity._id],
      });

      retainedAmenity.is_active = false;
      await retainedAmenity.save();

      const updated = await updateProperty(property._id, {
        amenities: [retainedAmenity._id, secondAmenity._id],
      });

      expect(updated.amenities).toHaveLength(2);

      expect(updated.amenities.map((id) => id.toString())).toContain(
        retainedAmenity._id.toString(),
      );

      expect(updated.amenities.map((id) => id.toString())).toContain(
        secondAmenity._id.toString(),
      );
    });

    it("rejects adding a new inactive amenity", async () => {
      const property = await createTestProperty();

      await expect(
        updateProperty(property._id, {
          amenities: [inactiveAmenity._id],
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INACTIVE_REFERENCE",
      });
    });

    it("rejects adding a nonexistent amenity", async () => {
      const property = await createTestProperty();

      await expect(
        updateProperty(property._id, {
          amenities: [new mongoose.Types.ObjectId()],
        }),
      ).rejects.toMatchObject({
        statusCode: 404,
        code: "NOT_FOUND",
      });
    });

    it("rejects duplicate amenities during update", async () => {
      const property = await createTestProperty();

      await expect(
        updateProperty(property._id, {
          amenities: [baseAmenity._id, baseAmenity._id],
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "DUPLICATE_REFERENCE",
      });
    });

    it("allows removing all amenities", async () => {
      const property = await createTestProperty({
        amenities: [baseAmenity._id],
      });

      const updated = await updateProperty(property._id, {
        amenities: [],
      });

      expect(updated.amenities).toEqual([]);
    });

    it("allows assigning an existing address", async () => {
      const property = await createTestProperty();

      const updated = await updateProperty(property._id, {
        address: baseAddress._id,
      });

      expect(updated.address.toString()).toBe(baseAddress._id.toString());
    });

    it("rejects an invalid address during update", async () => {
      const property = await createTestProperty();

      await expect(
        updateProperty(property._id, {
          address: "invalid-id",
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_REFERENCE",
      });
    });

    it("rejects a nonexistent address during update", async () => {
      const property = await createTestProperty();

      await expect(
        updateProperty(property._id, {
          address: new mongoose.Types.ObjectId(),
        }),
      ).rejects.toMatchObject({
        statusCode: 404,
        code: "NOT_FOUND",
      });
    });

    it("allows removing an existing address", async () => {
      const property = await createTestProperty({
        address: baseAddress._id,
      });

      const updated = await updateProperty(property._id, {
        address: null,
      });

      expect(updated.address).toBeNull();
    });

    it("rejects invalid model data during update", async () => {
      const property = await createTestProperty();

      await expect(
        updateProperty(property._id, {
          title: "A",
        }),
      ).rejects.toBeInstanceOf(mongoose.Error.ValidationError);
    });
  });

  // =====================================
  // GET PROPERTY BY ID
  // استرجاع عقار بواسطة المعرّف
  // =====================================

  describe("getPropertyById", () => {
    it("returns an existing property", async () => {
      const property = await createTestProperty();

      const result = await getPropertyById(property._id);

      expect(result).toBeInstanceOf(Property);

      expect(result._id.toString()).toBe(property._id.toString());
    });

    it("rejects an invalid property ID", async () => {
      await expect(getPropertyById("invalid-id")).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_REFERENCE",
      });
    });

    it("rejects a nonexistent property ID", async () => {
      await expect(
        getPropertyById(new mongoose.Types.ObjectId()),
      ).rejects.toMatchObject({
        statusCode: 404,
        code: "NOT_FOUND",
      });
    });


it("returns a property using an active transaction session", async () => {
  const property = await createTestProperty();
  const session = await mongoose.startSession();

  try {
    session.startTransaction();

    const result = await getPropertyById(property._id, {
      session,
    });

    expect(result).toBeInstanceOf(Property);
    expect(result._id.toString()).toBe(property._id.toString());
  } finally {
    if (session.inTransaction()) {
      await session.abortTransaction();
    }

    await session.endSession();
  }
});

it("rejects an invalid transaction session", async () => {
  await expect(
    getPropertyById(new mongoose.Types.ObjectId(), {
      session: {},
    }),
  ).rejects.toMatchObject({
    statusCode: 400,
    code: "TRANSACTION_SESSION_REQUIRED",
  });
});

it("rejects an inactive transaction session", async () => {
  const session = await mongoose.startSession();

  try {
    await expect(
      getPropertyById(new mongoose.Types.ObjectId(), {
        session,
      }),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: "TRANSACTION_NOT_ACTIVE",
    });
  } finally {
    await session.endSession();
  }
});

  });

  // =====================================
  // GET PROPERTIES
  // استرجاع قائمة العقارات
  // =====================================

  describe("getProperties", () => {
    it("returns properties", async () => {
      await createTestProperty();
      await createTestProperty();

      const properties = await getProperties();

      expect(Array.isArray(properties)).toBe(true);
      expect(properties.length).toBeGreaterThanOrEqual(2);
    });

    it("filters properties by category_id", async () => {
      await createTestProperty({
        category_id: secondCategory._id,
        classification_id: secondClassification._id,
      });

      const properties = await getProperties({
        category_id: secondCategory._id,
      });

      expect(properties.length).toBeGreaterThan(0);

      expect(
        properties.every(
          (property) =>
            property.category_id.toString() === secondCategory._id.toString(),
        ),
      ).toBe(true);
    });

    it("filters properties by classification_id", async () => {
      await createTestProperty({
        category_id: secondCategory._id,
        classification_id: secondClassification._id,
      });

      const properties = await getProperties({
        classification_id: secondClassification._id,
      });

      expect(properties.length).toBeGreaterThan(0);

      expect(
        properties.every(
          (property) =>
            property.classification_id.toString() ===
            secondClassification._id.toString(),
        ),
      ).toBe(true);
    });

    it("filters properties by currentAvailability", async () => {
      await createTestProperty({
        currentAvailability: "unavailable",
      });

      const properties = await getProperties({
        currentAvailability: "unavailable",
      });

      expect(properties.length).toBeGreaterThan(0);

      expect(
        properties.every(
          (property) => property.currentAvailability === "unavailable",
        ),
      ).toBe(true);
    });

    it("rejects null filters", async () => {
      await expect(getProperties(null)).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_PROPERTY_DATA",
      });
    });

    it("rejects array filters", async () => {
      await expect(getProperties([])).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_PROPERTY_DATA",
      });
    });

    it("rejects unsupported filter fields", async () => {
      await expect(
        getProperties({
          unknownField: true,
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_PROPERTY_FILTER",
      });
    });

    it("rejects invalid category filter IDs", async () => {
      await expect(
        getProperties({
          category_id: "invalid-id",
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_REFERENCE",
      });
    });

    it("rejects invalid classification filter IDs", async () => {
      await expect(
        getProperties({
          classification_id: "invalid-id",
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_REFERENCE",
      });
    });

    it("returns an empty array when no properties match", async () => {
      const properties = await getProperties({
        currentAvailability: "unavailable",
        category_id: new mongoose.Types.ObjectId(),
      });

      expect(properties).toEqual([]);
    });
  });

  // =====================================
  // DELETE PROPERTY
  // حذف العقار
  // =====================================

  describe("deleteProperty", () => {
    it("deletes an existing property", async () => {
      const property = await createTestProperty();

      const deleted = await deleteProperty(property._id);

      expect(deleted._id.toString()).toBe(property._id.toString());

      await expect(Property.findById(property._id)).resolves.toBeNull();
    });

    it("rejects an invalid property ID", async () => {
      await expect(deleteProperty("invalid-id")).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_REFERENCE",
      });
    });

    it("rejects a nonexistent property ID", async () => {
      await expect(
        deleteProperty(new mongoose.Types.ObjectId()),
      ).rejects.toMatchObject({
        statusCode: 404,
        code: "NOT_FOUND",
      });
    });
  });
});
