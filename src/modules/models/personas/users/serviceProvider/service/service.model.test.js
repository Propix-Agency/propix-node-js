import mongoose from "mongoose";
import { describe, it, expect } from "vitest";

import Service, {
  SERVICE_MODES,
  SERVICE_SCOPE_TYPES,
} from "./service.model.js";

describe("Service Model", () => {
  const serviceProviderProfileId = new mongoose.Types.ObjectId();

  const categoryId = new mongoose.Types.ObjectId();
  const classificationId = new mongoose.Types.ObjectId();

  const cityId = new mongoose.Types.ObjectId();
  const regionId = new mongoose.Types.ObjectId();
  const anotherCityId = new mongoose.Types.ObjectId();
  const anotherRegionId = new mongoose.Types.ObjectId();

  const validService = {
    service_provider_profile_id: serviceProviderProfileId,
    service_title: "Home Maintenance",
    service_category_id: categoryId,
    service_classification_id: classificationId,
    service_mode: "at_customer_location",
    service_scope: [
      {
        area_type: "city",
        area_id: cityId,
      },
    ],
  };

  // --------------------------------------------------
  // Schema Validation
  // --------------------------------------------------

  it("should create a valid service", async () => {
    const service = new Service(validService);

    await expect(service.validate()).resolves.toBeUndefined();

    expect(service.service_title).toBe("Home Maintenance");
    expect(service.service_scope).toHaveLength(1);
  });

  it("should require service_provider_profile_id", async () => {
    const service = new Service({
      ...validService,
      service_provider_profile_id: undefined,
    });

    await expect(service.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });
  });

  it("should require service_title", async () => {
    const service = new Service({
      ...validService,
      service_title: undefined,
    });

    await expect(service.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });
  });

  it("should reject service_title shorter than 2 characters", async () => {
    const service = new Service({
      ...validService,
      service_title: "A",
    });

    await expect(service.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });
  });

  it("should reject service_title exceeding 120 characters", async () => {
    const service = new Service({
      ...validService,
      service_title: "a".repeat(121),
    });

    await expect(service.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });
  });

  it("should require service_category_id", async () => {
    const service = new Service({
      ...validService,
      service_category_id: undefined,
    });

    await expect(service.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });
  });

  it("should require service_classification_id", async () => {
    const service = new Service({
      ...validService,
      service_classification_id: undefined,
    });

    await expect(service.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });
  });

  // --------------------------------------------------
  // Service Modes
  // --------------------------------------------------

  it("should support all service modes", async () => {
    for (const serviceMode of SERVICE_MODES) {
      const service = new Service({
        ...validService,
        service_mode: serviceMode,
      });

      await expect(service.validate()).resolves.toBeUndefined();
    }
  });

  it("should reject invalid service mode", async () => {
    const service = new Service({
      ...validService,
      service_mode: "online",
    });

    await expect(service.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });
  });

  // --------------------------------------------------
  // Service Scope
  // --------------------------------------------------

  it("should support city and region service scopes", async () => {
    for (const areaType of SERVICE_SCOPE_TYPES) {
      const service = new Service({
        ...validService,
        service_scope: [
          {
            area_type: areaType,
            area_id: areaType === "city" ? cityId : regionId,
          },
        ],
      });

      await expect(service.validate()).resolves.toBeUndefined();
    }
  });

  it("should allow multiple distinct geographical areas", async () => {
    const service = new Service({
      ...validService,
      service_scope: [
        {
          area_type: "city",
          area_id: cityId,
        },
        {
          area_type: "region",
          area_id: regionId,
        },
        {
          area_type: "city",
          area_id: anotherCityId,
        },
        {
          area_type: "region",
          area_id: anotherRegionId,
        },
      ],
    });

    await expect(service.validate()).resolves.toBeUndefined();

    expect(service.service_scope).toHaveLength(4);
  });

  it("should require a geographical scope for customer-location services", async () => {
    const service = new Service({
      ...validService,
      service_scope: [],
    });

    await expect(service.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });
  });

  it("should allow remote services without geographical scope", async () => {
    const service = new Service({
      ...validService,
      service_mode: "remote",
      service_scope: [],
    });

    await expect(service.validate()).resolves.toBeUndefined();
  });

  it("should allow provider-location services without geographical scope", async () => {
    const service = new Service({
      ...validService,
      service_mode: "at_provider_location",
      service_scope: [],
    });

    await expect(service.validate()).resolves.toBeUndefined();
  });

  it("should reject duplicate geographical areas", async () => {
    const service = new Service({
      ...validService,
      service_scope: [
        { area_type: "city", area_id: cityId },
        { area_type: "city", area_id: cityId },
      ],
    });

    await expect(service.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });
  });

  it("should reject duplicate geographical regions", async () => {
    const service = new Service({
      ...validService,
      service_scope: [
        { area_type: "region", area_id: regionId },
        { area_type: "region", area_id: regionId },
      ],
    });

    await expect(service.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });
  });

  it("should reject invalid geographical area type", async () => {
    const service = new Service({
      ...validService,
      service_scope: [
        {
          area_type: "country",
          area_id: cityId,
        },
      ],
    });

    await expect(service.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });
  });

  it("should reject service scope entries without area_type", async () => {
    const service = new Service({
      ...validService,
      service_scope: [
        {
          area_id: cityId,
        },
      ],
    });

    await expect(service.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });
  });

  it("should reject service scope entries without area_id", async () => {
    const service = new Service({
      ...validService,
      service_scope: [
        {
          area_type: "city",
        },
      ],
    });

    await expect(service.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });
  });

  it("should reject invalid area_id values", async () => {
    const service = new Service({
      ...validService,
      service_scope: [
        {
          area_type: "city",
          area_id: "invalid-object-id",
        },
      ],
    });

    await expect(service.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });
  });

  it("should reject unknown fields inside service scope", async () => {
    const service = new Service({
      ...validService,
      service_scope: [
        {
          area_type: "city",
          area_id: cityId,
          unknown_field: true,
        },
      ],
    });

    await expect(service.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });
  });

  // --------------------------------------------------
  // Starting Price
  // --------------------------------------------------

  it("should allow a valid starting price", async () => {
    const service = new Service({
      ...validService,
      service_starting_price: {
        amount: 2500,
        currency: "USD",
      },
    });

    await expect(service.validate()).resolves.toBeUndefined();
  });

  it("should allow a zero starting price", async () => {
    const service = new Service({
      ...validService,
      service_starting_price: {
        amount: 0,
        currency: "USD",
      },
    });

    await expect(service.validate()).resolves.toBeUndefined();

    expect(service.service_starting_price.amount).toBe(0);
  });

  it("should require starting price amount", async () => {
    const service = new Service({
      ...validService,
      service_starting_price: {
        currency: "USD",
      },
    });

    await expect(service.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });
  });

  it("should require starting price currency", async () => {
    const service = new Service({
      ...validService,
      service_starting_price: {
        amount: 1000,
      },
    });

    await expect(service.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });
  });

  it("should reject a negative starting price", async () => {
    const service = new Service({
      ...validService,
      service_starting_price: {
        amount: -100,
        currency: "USD",
      },
    });

    await expect(service.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });
  });

  it("should reject a non-integer starting price", async () => {
    const service = new Service({
      ...validService,
      service_starting_price: {
        amount: 10.5,
        currency: "USD",
      },
    });

    await expect(service.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });
  });

  it("should reject an invalid starting price currency", async () => {
    const service = new Service({
      ...validService,
      service_starting_price: {
        amount: 1000,
        currency: "EUR",
      },
    });

    await expect(service.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });
  });

  it("should reject starting price exceeding Number.MAX_SAFE_INTEGER", async () => {
    const service = new Service({
      ...validService,
      service_starting_price: {
        amount: Number.MAX_SAFE_INTEGER + 1,
        currency: "USD",
      },
    });

    await expect(service.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });
  });

  // --------------------------------------------------
  // Payment Settings
  // --------------------------------------------------

  it("should inherit payment settings by default", () => {
    const service = new Service(validService);

    expect(service.payment_currency).toBeNull();
    expect(service.payment_methods).toBeNull();
  });

  it("should allow overriding payment settings", async () => {
    const service = new Service({
      ...validService,
      payment_currency: "LBP",
      payment_methods: ["Cash", "Whish Money"],
    });

    await expect(service.validate()).resolves.toBeUndefined();

    expect(service.payment_currency).toBe("LBP");
    expect(service.payment_methods).toEqual(["Cash", "Whish Money"]);
  });

  it("should reject invalid payment currency", async () => {
    const service = new Service({
      ...validService,
      payment_currency: "EUR",
    });

    await expect(service.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });
  });

  it("should reject invalid payment methods", async () => {
    const service = new Service({
      ...validService,
      payment_methods: ["Bitcoin"],
    });

    await expect(service.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });
  });

  it("should allow an empty payment methods array", async () => {
    const service = new Service({
      ...validService,
      payment_methods: [],
    });

    await expect(service.validate()).resolves.toBeUndefined();

    expect(service.payment_methods).toEqual([]);
  });

  // --------------------------------------------------
  // Default Values
  // --------------------------------------------------

  it("should use an empty array as the default service scope", () => {
    const service = new Service({
      ...validService,
      service_mode: "remote",
      service_scope: undefined,
    });

    expect(service.service_scope).toEqual([]);
  });

  it("should use null as the default service description", () => {
    const service = new Service(validService);

    expect(service.service_description).toBeNull();
  });

  it("should use null as the default starting price", () => {
    const service = new Service(validService);

    expect(service.service_starting_price).toBeNull();
  });

  it("should use null as the default payment currency", () => {
    const service = new Service(validService);

    expect(service.payment_currency).toBeNull();
  });

  it("should use null as the default payment methods", () => {
    const service = new Service(validService);

    expect(service.payment_methods).toBeNull();
  });

  // --------------------------------------------------
  // String Fields
  // --------------------------------------------------

  it("should trim string fields", async () => {
    const service = new Service({
      ...validService,
      service_title: "  Home Maintenance  ",
      service_description: "  Professional service  ",
    });

    await expect(service.validate()).resolves.toBeUndefined();

    expect(service.service_title).toBe("Home Maintenance");
    expect(service.service_description).toBe("Professional service");
  });

  it("should reject service_description exceeding 2000 characters", async () => {
    const service = new Service({
      ...validService,
      service_description: "a".repeat(2001),
    });

    await expect(service.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });
  });

  // --------------------------------------------------
  // Schema Configuration
  // --------------------------------------------------

  it("should reject unknown root fields", () => {
    expect(
      () =>
        new Service({
          ...validService,
          unknown_field: true,
        }),
    ).toThrow(mongoose.Error.StrictModeError);
  });

  it("should enable timestamps", () => {
    expect(Service.schema.options.timestamps).toBe(true);
  });

  it("should define createdAt and updatedAt timestamps", () => {
    expect(Service.schema.path("createdAt")).toBeDefined();
    expect(Service.schema.path("updatedAt")).toBeDefined();
  });

  it("should disable versionKey", () => {
    expect(Service.schema.options.versionKey).toBe(false);
  });

  it("should make service_provider_profile_id immutable", () => {
    expect(
      Service.schema.path("service_provider_profile_id").options.immutable,
    ).toBe(true);
  });

  // --------------------------------------------------
  // Indexes
  // --------------------------------------------------

  it("should define the provider services index", () => {
    const indexes = Service.schema.indexes();

    expect(
      indexes.some(
        ([fields]) =>
          fields.service_provider_profile_id === 1 && fields.createdAt === -1,
      ),
    ).toBe(true);
  });

  it("should define the category and classification index", () => {
    const indexes = Service.schema.indexes();

    expect(
      indexes.some(
        ([fields]) =>
          fields.service_category_id === 1 &&
          fields.service_classification_id === 1,
      ),
    ).toBe(true);
  });
});
