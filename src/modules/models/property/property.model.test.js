import { describe, expect, it } from "vitest";
import mongoose from "mongoose";

import Property from "./property.model.js";

const { Types } = mongoose;

const objectId = () => new Types.ObjectId();

function validProperty(overrides = {}) {
  return new Property({
    title: "Modern Apartment in Beirut",
    category_id: objectId(),
    classification_id: objectId(),
    description: "A modern apartment in Beirut.",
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

// -------------------------------------
// Basic Information
// المعلومات الأساسية
// -------------------------------------

describe("Property Model - Basic Information", () => {
  it("accepts a valid property", async () => {
    await expect(validProperty().validate()).resolves.toBeUndefined();
  });

  it("requires a title", async () => {
    const property = validProperty({ title: undefined });
    await expectInvalid(property, "title");
  });

  it("trims the title", async () => {
    const property = validProperty({
      title: "  Modern Apartment  ",
    });

    await property.validate();

    expect(property.title).toBe("Modern Apartment");
  });

  it("rejects titles shorter than 3 characters", async () => {
    const property = validProperty({ title: "AB" });
    await expectInvalid(property, "title");
  });

  it("rejects titles longer than 150 characters", async () => {
    const property = validProperty({
      title: "A".repeat(151),
    });

    await expectInvalid(property, "title");
  });

  it("requires a category_id", async () => {
    const property = validProperty({
      category_id: undefined,
    });

    await expectInvalid(property, "category_id");
  });

  it("requires a classification_id", async () => {
    const property = validProperty({
      classification_id: undefined,
    });

    await expectInvalid(property, "classification_id");
  });

  it("rejects an invalid category_id", async () => {
    const property = validProperty({
      category_id: "invalid-object-id",
    });

    await expectInvalid(property, "category_id");
  });

  it("rejects an invalid classification_id", async () => {
    const property = validProperty({
      classification_id: "invalid-object-id",
    });

    await expectInvalid(property, "classification_id");
  });

  it("accepts valid category and classification ObjectIds", async () => {
    const categoryId = objectId();
    const classificationId = objectId();

    const property = validProperty({
      category_id: categoryId,
      classification_id: classificationId,
    });

    await property.validate();

    expect(property.category_id).toEqual(categoryId);
    expect(property.classification_id).toEqual(classificationId);
  });

  it("uses an empty description by default", () => {
    const property = validProperty({
      description: undefined,
    });

    expect(property.description).toBe("");
  });

  it("rejects descriptions longer than 5000 characters", async () => {
    const property = validProperty({
      description: "A".repeat(5001),
    });

    await expectInvalid(property, "description");
  });
});

// -------------------------------------
// Availability
// التوفر
// -------------------------------------

describe("Property Model - Availability", () => {
  it("defaults availability to available", () => {
    const property = validProperty();

    expect(property.currentAvailability).toBe("available");
  });

  it("accepts unavailable status", async () => {
    const property = validProperty({
      currentAvailability: "unavailable",
    });

    await expect(property.validate()).resolves.toBeUndefined();
  });

  it("rejects unsupported availability statuses", async () => {
    const property = validProperty({
      currentAvailability: "reserved",
    });

    await expectInvalid(property, "currentAvailability");
  });

  it("accepts a valid availableFrom date", async () => {
    const property = validProperty({
      availableFrom: new Date("2027-01-01"),
    });

    await expect(property.validate()).resolves.toBeUndefined();
  });

  it("rejects invalid availableFrom dates", async () => {
    const property = validProperty({
      availableFrom: "not-a-date",
    });

    await expectInvalid(property, "availableFrom");
  });
});

// -------------------------------------
// Purposes
// أغراض الإعلان
// -------------------------------------

describe("Property Model - Purposes", () => {
  it("defaults purposes to an empty array", () => {
    const property = validProperty();

    expect(property.purposes).toEqual([]);
  });

  it("accepts the sale purpose", async () => {
    const property = validProperty({
      purposes: [{ type: "sale" }],
    });

    await expect(property.validate()).resolves.toBeUndefined();
  });

  it("accepts the rent purpose", async () => {
    const property = validProperty({
      purposes: [{ type: "rent" }],
    });

    await expect(property.validate()).resolves.toBeUndefined();
  });

  it("accepts the investment purpose", async () => {
    const property = validProperty({
      purposes: [{ type: "investment" }],
    });

    await expect(property.validate()).resolves.toBeUndefined();
  });

  it("accepts the auction purpose", async () => {
    const property = validProperty({
      purposes: [{ type: "auction" }],
    });

    await expect(property.validate()).resolves.toBeUndefined();
  });

  it("rejects unsupported purposes", async () => {
    const property = validProperty({
      purposes: [{ type: "exchange" }],
    });

    await expectInvalid(property, "purposes.0.type");
  });

  it("rejects duplicate purposes", async () => {
    const property = validProperty({
      purposes: [{ type: "sale" }, { type: "sale" }],
    });

    await expectInvalid(property, "purposes");
  });
});

// -------------------------------------
// Pricing
// التسعير
// -------------------------------------

describe("Property Model - Pricing", () => {
  it("accepts a valid USD amount in minor units", async () => {
    const property = validProperty({
      purposes: [
        {
          type: "sale",
          pricing: {
            money: {
              amount: 500,
              currency: "USD",
            },
          },
        },
      ],
    });

    await expect(property.validate()).resolves.toBeUndefined();
  });

  it("accepts a valid LBP amount", async () => {
    const property = validProperty({
      purposes: [
        {
          type: "sale",
          pricing: {
            money: {
              amount: 5000,
              currency: "LBP",
            },
          },
        },
      ],
    });

    await expect(property.validate()).resolves.toBeUndefined();
  });

  it("allows pricing to be omitted", async () => {
    const property = validProperty({
      purposes: [{ type: "sale" }],
    });

    await expect(property.validate()).resolves.toBeUndefined();
  });

  it("rejects negative money amounts", async () => {
    const property = validProperty({
      purposes: [
        {
          type: "sale",
          pricing: {
            money: {
              amount: -100,
              currency: "USD",
            },
          },
        },
      ],
    });

    await expectInvalid(property, "purposes.0.pricing.money.amount");
  });

  it("rejects fractional money amounts", async () => {
    const property = validProperty({
      purposes: [
        {
          type: "sale",
          pricing: {
            money: {
              amount: 10.5,
              currency: "USD",
            },
          },
        },
      ],
    });

    await expectInvalid(property, "purposes.0.pricing.money.amount");
  });

  it("rejects unsafe integer money amounts", async () => {
    const property = validProperty({
      purposes: [
        {
          type: "sale",
          pricing: {
            money: {
              amount: Number.MAX_SAFE_INTEGER + 1,
              currency: "USD",
            },
          },
        },
      ],
    });

    await expectInvalid(property, "purposes.0.pricing.money.amount");
  });

  it("requires currency when money is provided", async () => {
    const property = validProperty({
      purposes: [
        {
          type: "sale",
          pricing: {
            money: {
              amount: 500,
            },
          },
        },
      ],
    });

    await expectInvalid(property, "purposes.0.pricing.money.currency");
  });

  it("requires amount when money is provided", async () => {
    const property = validProperty({
      purposes: [
        {
          type: "sale",
          pricing: {
            money: {
              currency: "USD",
            },
          },
        },
      ],
    });

    await expectInvalid(property, "purposes.0.pricing.money.amount");
  });

  it("rejects unsupported currencies", async () => {
    const property = validProperty({
      purposes: [
        {
          type: "sale",
          pricing: {
            money: {
              amount: 500,
              currency: "EUR",
            },
          },
        },
      ],
    });

    await expectInvalid(property, "purposes.0.pricing.money.currency");
  });

  it("rejects unsupported billing periods", async () => {
    const property = validProperty({
      purposes: [
        {
          type: "rent",
          pricing: {
            money: {
              amount: 500,
              currency: "USD",
            },
            billingPeriod: "hourly",
          },
        },
      ],
    });

    await expectInvalid(property, "purposes.0.pricing.billingPeriod");
  });
});

// -------------------------------------
// Rent Terms
// شروط الإيجار
// -------------------------------------

describe("Property Model - Rent Terms", () => {
  it("accepts a monthly rental price", async () => {
    const property = validProperty({
      purposes: [
        {
          type: "rent",
          pricing: {
            money: {
              amount: 50000,
              currency: "USD",
            },
            billingPeriod: "monthly",
          },
        },
      ],
    });

    await expect(property.validate()).resolves.toBeUndefined();
  });

  it("accepts legal contract requirements for rent", async () => {
    const property = validProperty({
      purposes: [
        {
          type: "rent",
          legalContractRequired: true,
        },
      ],
    });

    await expect(property.validate()).resolves.toBeUndefined();
  });

  it("rejects rent-specific due information on non-rent purposes", async () => {
    const property = validProperty({
      purposes: [
        {
          type: "sale",
          due: "monthly",
        },
      ],
    });

    await expectInvalid(property, "purposes");
  });

  it("rejects rent-specific contract duration on non-rent purposes", async () => {
    const property = validProperty({
      purposes: [
        {
          type: "sale",
          legalContractDuration: 12,
        },
      ],
    });

    await expectInvalid(property, "purposes");
  });
});

// -------------------------------------
// Specifications
// مواصفات العقار
// -------------------------------------

describe("Property Model - Specifications", () => {
  it("defaults specifications to an empty object", () => {
    const property = validProperty();

    expect(property.specifications).toEqual({});
  });

  it("accepts a plain specifications object", async () => {
    const property = validProperty({
      specifications: {
        bedrooms: 3,
        bathrooms: 2,
        area: 150,
      },
    });

    await expect(property.validate()).resolves.toBeUndefined();
  });

  it("rejects array specifications", async () => {
    const property = validProperty({
      specifications: ["bedrooms", "bathrooms"],
    });

    await expectInvalid(property, "specifications");
  });

  it("rejects string specifications", async () => {
    const property = validProperty({
      specifications: "three bedrooms",
    });

    await expectInvalid(property, "specifications");
  });
});

// -------------------------------------
// Amenities
// مرافق العقار
// -------------------------------------

describe("Property Model - Amenities", () => {
  it("defaults amenities to an empty array", () => {
    const property = validProperty();

    expect(property.amenities).toEqual([]);
  });

  it("accepts valid amenity ObjectIds", async () => {
    const amenities = [objectId(), objectId(), objectId(), objectId()];

    const property = validProperty({ amenities });

    await expect(property.validate()).resolves.toBeUndefined();

    expect(property.amenities).toHaveLength(4);
    expect(property.amenities).toEqual(amenities);
  });

  it("rejects invalid amenity ObjectIds", async () => {
    const property = validProperty({
      amenities: ["invalid-object-id"],
    });

    await expectInvalid(property, "amenities.0");
  });

  it("rejects duplicate amenity ObjectIds", async () => {
    const amenityId = objectId();

    const property = validProperty({
      amenities: [amenityId, amenityId],
    });

    await expectInvalid(property, "amenities");
  });

  it("accepts different amenity ObjectIds", async () => {
    const property = validProperty({
      amenities: [objectId(), objectId()],
    });

    await expect(property.validate()).resolves.toBeUndefined();
  });

  it("references the registered PropertyAmenity model", () => {
    const amenitiesPath = Property.schema.path("amenities");

    expect(amenitiesPath.embeddedSchemaType.options.ref).toBe(
      "PropertyAmenity",
    );
  });
});

// -------------------------------------
// Address
// العنوان
// -------------------------------------

describe("Property Model - Address", () => {
  it("accepts a valid Address ObjectId", async () => {
    const property = validProperty({
      address: objectId(),
    });

    await expect(property.validate()).resolves.toBeUndefined();
  });

  it("rejects an invalid Address ObjectId", async () => {
    const property = validProperty({
      address: "invalid-object-id",
    });

    await expectInvalid(property, "address");
  });

  it("references the registered Address model", () => {
    expect(Property.schema.path("address").options.ref).toBe("Address");
  });
});

// -------------------------------------
// References
// المراجع
// -------------------------------------

describe("Property Model - References", () => {
  it("references PropertyCategory for category_id", () => {
    expect(Property.schema.path("category_id").options.ref).toBe(
      "PropertyCategory",
    );
  });

  it("references PropertyClassification for classification_id", () => {
    expect(Property.schema.path("classification_id").options.ref).toBe(
      "PropertyClassification",
    );
  });

  it("defines category_id as an ObjectId", () => {
    expect(Property.schema.path("category_id").instance).toBe("ObjectId");
  });

  it("defines classification_id as an ObjectId", () => {
    expect(Property.schema.path("classification_id").instance).toBe("ObjectId");
  });
});

// -------------------------------------
// Schema Configuration
// إعدادات المخطط
// -------------------------------------

describe("Property Model - Schema Configuration", () => {
  it("enables timestamps", () => {
    expect(Property.schema.options.timestamps).toBe(true);
  });

  it("uses strict throw mode", () => {
    expect(Property.schema.options.strict).toBe("throw");
  });

  it("disables minimization", () => {
    expect(Property.schema.options.minimize).toBe(false);
  });

  it("defines the expected indexes", () => {
    const indexes = Property.schema.indexes();

    const indexKeys = indexes.map(([keys]) => keys);

    expect(indexKeys).toContainEqual({
      category_id: 1,
      classification_id: 1,
      currentAvailability: 1,
    });

    expect(indexKeys).toContainEqual({
      address: 1,
    });

    expect(indexKeys).toContainEqual({
      "purposes.type": 1,
    });

    expect(indexKeys).toContainEqual({
      currentAvailability: 1,
      createdAt: -1,
    });

    expect(indexKeys).toContainEqual({
      title: "text",
      description: "text",
    });
  });
});
