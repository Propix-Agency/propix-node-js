import { describe, it, expect } from "vitest";
import mongoose from "mongoose";
import Wish, {
  WISH_TYPES,
  WISH_STATUSES,
  WISH_PROPERTY_PURPOSES,
  WISH_LOCATION_TYPES,
  WISH_SERVICE_MODES,
} from "./wish.model.js";

const createId = () => new mongoose.Types.ObjectId();

const createLocation = (areaType = "city") => ({
  area_type: areaType,
  area_id: createId(),
});

const createBudget = (min, max, currency = "USD") => ({
  ...(min !== undefined ? { min: { amount: min, currency } } : {}),
  ...(max !== undefined ? { max: { amount: max, currency } } : {}),
});

const createPropertyWish = (overrides = {}) => ({
  user_id: createId(),
  wish_type: "property",
  title: "Apartment for rent",
  description: "Looking for a suitable apartment.",
  category_id: createId(),
  classification_id: createId(),
  purposes: ["rent"],
  location: [createLocation("city")],
  expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
  ...overrides,
});

const createServiceWish = (overrides = {}) => ({
  user_id: createId(),
  wish_type: "service",
  title: "Looking for an electrician",
  description: "Need an experienced electrician.",
  category_id: createId(),
  classification_id: createId(),
  service_mode: "at_customer_location",
  location: [createLocation("city")],
  expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
  ...overrides,
});

describe("Wish Model", () => {
  // -------------------------------------
  // 1. Constants
  // -------------------------------------

  describe("Constants", () => {
    it("should define supported wish types", () => {
      expect(WISH_TYPES).toEqual(["property", "service"]);
    });

    it("should define supported wish statuses", () => {
      expect(WISH_STATUSES).toEqual([
        "active",
        "paused",
        "fulfilled",
        "expired",
        "cancelled",
      ]);
    });

    it("should define supported property purposes", () => {
      expect(WISH_PROPERTY_PURPOSES).toEqual(["sale", "rent", "investment"]);
    });

    it("should define supported location types", () => {
      expect(WISH_LOCATION_TYPES).toEqual(["city", "region"]);
    });

    it("should define supported service modes", () => {
      expect(WISH_SERVICE_MODES).toEqual([
        "at_customer_location",
        "at_provider_location",
        "remote",
      ]);
    });
  });

  // -------------------------------------
  // 2. Basic Schema
  // -------------------------------------

  describe("Basic Schema", () => {
    it("should create a valid property wish", async () => {
      const wish = new Wish(createPropertyWish());

      await expect(wish.validate()).resolves.toBeUndefined();
    });

    it("should create a valid service wish", async () => {
      const wish = new Wish(createServiceWish());

      await expect(wish.validate()).resolves.toBeUndefined();
    });

    it("should require user_id", async () => {
      const wish = new Wish(createPropertyWish({ user_id: undefined }));

      await expect(wish.validate()).rejects.toThrow();
    });

    it("should reject an invalid user_id", async () => {
      const wish = new Wish(createPropertyWish({ user_id: "invalid-id" }));

      await expect(wish.validate()).rejects.toThrow();
    });

    it("should require wish_type", async () => {
      const wish = new Wish(createPropertyWish({ wish_type: undefined }));

      await expect(wish.validate()).rejects.toThrow();
    });

    it("should reject an unsupported wish_type", async () => {
      const wish = new Wish(createPropertyWish({ wish_type: "business" }));

      await expect(wish.validate()).rejects.toThrow();
    });

    it("should require title", async () => {
      const wish = new Wish(createPropertyWish({ title: undefined }));

      await expect(wish.validate()).rejects.toThrow();
    });

    it("should trim title", async () => {
      const wish = new Wish(createPropertyWish({ title: "  Apartment  " }));

      await wish.validate();

      expect(wish.title).toBe("Apartment");
    });

    it("should reject a title shorter than the minimum length", async () => {
      const wish = new Wish(createPropertyWish({ title: "A" }));

      await expect(wish.validate()).rejects.toThrow();
    });

    it("should reject a title longer than the maximum length", async () => {
      const wish = new Wish(createPropertyWish({ title: "A".repeat(151) }));

      await expect(wish.validate()).rejects.toThrow();
    });

    it("should allow an optional description", async () => {
      const wish = new Wish(createPropertyWish({ description: undefined }));

      await expect(wish.validate()).resolves.toBeUndefined();
    });

    it("should reject a description exceeding the maximum length", async () => {
      const wish = new Wish(
        createPropertyWish({ description: "A".repeat(2001) }),
      );

      await expect(wish.validate()).rejects.toThrow();
    });

    it("should reject unknown fields", () => {
      expect(
        () =>
          new Wish({
            ...createPropertyWish(),
            unknown_field: true,
          }),
      ).toThrow(/unknown_field/);
    });

    it("should define timestamps", () => {
      expect(Wish.schema.options.timestamps).toBe(true);
    });

    it("should disable the version key", () => {
      expect(Wish.schema.options.versionKey).toBe(false);
    });

    it('should use strict "throw"', () => {
      expect(Wish.schema.options.strict).toBe("throw");
    });
  });

  // -------------------------------------
  // 3. Status
  // -------------------------------------

  describe("Status", () => {
    it("should default status to active", () => {
      const wish = new Wish(createPropertyWish());

      expect(wish.status).toBe("active");
    });

    it.each(["active", "paused", "fulfilled", "expired", "cancelled"])(
      "should accept status %s",
      async (status) => {
        const wish = new Wish(createPropertyWish({ status }));

        await expect(wish.validate()).resolves.toBeUndefined();
      },
    );

    it("should reject an unsupported status", async () => {
      const wish = new Wish(createPropertyWish({ status: "deleted" }));

      await expect(wish.validate()).rejects.toThrow();
    });
  });

  // -------------------------------------
  // 4. Budget
  // -------------------------------------

  describe("Budget", () => {
    it("should allow a wish without a budget", async () => {
      const wish = new Wish(createPropertyWish());

      await expect(wish.validate()).resolves.toBeUndefined();
    });

    it("should accept a budget with minimum and maximum", async () => {
      const wish = new Wish(
        createPropertyWish({
          budget: createBudget(100000, 200000),
        }),
      );

      await expect(wish.validate()).resolves.toBeUndefined();
    });

    it("should accept a budget with only a minimum", async () => {
      const wish = new Wish(
        createPropertyWish({
          budget: createBudget(100000, undefined),
        }),
      );

      await expect(wish.validate()).resolves.toBeUndefined();
    });

    it("should accept a budget with only a maximum", async () => {
      const wish = new Wish(
        createPropertyWish({
          budget: createBudget(undefined, 200000),
        }),
      );

      await expect(wish.validate()).resolves.toBeUndefined();
    });

    it("should reject a negative minimum", async () => {
      const wish = new Wish(
        createPropertyWish({
          budget: createBudget(-100, 200000),
        }),
      );

      await expect(wish.validate()).rejects.toThrow();
    });

    it("should reject a negative maximum", async () => {
      const wish = new Wish(
        createPropertyWish({
          budget: createBudget(100, -200),
        }),
      );

      await expect(wish.validate()).rejects.toThrow();
    });

    it("should reject a non-integer money amount", async () => {
      const wish = new Wish(
        createPropertyWish({
          budget: createBudget(100.5, 200000),
        }),
      );

      await expect(wish.validate()).rejects.toThrow();
    });

    it("should reject a minimum greater than the maximum", async () => {
      const wish = new Wish(
        createPropertyWish({
          budget: createBudget(300000, 200000),
        }),
      );

      await expect(wish.validate()).rejects.toThrow();
    });

    it("should allow equal minimum and maximum", async () => {
      const wish = new Wish(
        createPropertyWish({
          budget: createBudget(200000, 200000),
        }),
      );

      await expect(wish.validate()).resolves.toBeUndefined();
    });

    it("should reject different currencies between minimum and maximum", async () => {
      const wish = new Wish(
        createPropertyWish({
          budget: {
            min: { amount: 100000, currency: "USD" },
            max: { amount: 200000, currency: "LBP" },
          },
        }),
      );

      await expect(wish.validate()).rejects.toThrow();
    });

    it("should reject an unsupported currency", async () => {
      const wish = new Wish(
        createPropertyWish({
          budget: {
            min: { amount: 100000, currency: "EUR" },
          },
        }),
      );

      await expect(wish.validate()).rejects.toThrow();
    });
  });

  // -------------------------------------
  // 5. Location
  // -------------------------------------

  describe("Location", () => {
    it("should allow multiple cities and regions", async () => {
      const wish = new Wish(
        createPropertyWish({
          location: [
            createLocation("city"),
            createLocation("region"),
            createLocation("city"),
          ],
        }),
      );

      await expect(wish.validate()).resolves.toBeUndefined();
    });

    it("should allow an empty location for property wishes", async () => {
      const wish = new Wish(createPropertyWish({ location: [] }));

      await expect(wish.validate()).resolves.toBeUndefined();
    });

    it("should reject an unsupported location type", async () => {
      const wish = new Wish(
        createPropertyWish({
          location: [
            {
              area_type: "country",
              area_id: createId(),
            },
          ],
        }),
      );

      await expect(wish.validate()).rejects.toThrow();
    });

    it("should require area_type", async () => {
      const wish = new Wish(
        createPropertyWish({
          location: [{ area_id: createId() }],
        }),
      );

      await expect(wish.validate()).rejects.toThrow();
    });

    it("should require area_id", async () => {
      const wish = new Wish(
        createPropertyWish({
          location: [{ area_type: "city" }],
        }),
      );

      await expect(wish.validate()).rejects.toThrow();
    });

    it("should reject an invalid area_id", async () => {
      const wish = new Wish(
        createPropertyWish({
          location: [
            {
              area_type: "city",
              area_id: "invalid-id",
            },
          ],
        }),
      );

      await expect(wish.validate()).rejects.toThrow();
    });

    it("should reject duplicate geographic areas", async () => {
      const cityId = createId();

      const wish = new Wish(
        createPropertyWish({
          location: [
            { area_type: "city", area_id: cityId },
            { area_type: "city", area_id: cityId },
          ],
        }),
      );

      await expect(wish.validate()).rejects.toThrow();
    });
  });

  // -------------------------------------
  // 6. Property Wish
  // -------------------------------------

  describe("Property Wish", () => {
    it("should require category_id", async () => {
      const wish = new Wish(createPropertyWish({ category_id: undefined }));

      await expect(wish.validate()).rejects.toThrow();
    });

    it("should require classification_id", async () => {
      const wish = new Wish(
        createPropertyWish({ classification_id: undefined }),
      );

      await expect(wish.validate()).rejects.toThrow();
    });

    it("should reject invalid category_id", async () => {
      const wish = new Wish(createPropertyWish({ category_id: "invalid-id" }));

      await expect(wish.validate()).rejects.toThrow();
    });

    it("should accept supported property purposes", async () => {
      const wish = new Wish(
        createPropertyWish({
          purposes: ["sale", "rent", "investment"],
        }),
      );

      await expect(wish.validate()).resolves.toBeUndefined();
    });

    it("should reject auction as a property wish purpose", async () => {
      const wish = new Wish(
        createPropertyWish({
          purposes: ["auction"],
        }),
      );

      await expect(wish.validate()).rejects.toThrow();
    });

    it("should reject duplicate property purposes", async () => {
      const wish = new Wish(
        createPropertyWish({
          purposes: ["rent", "rent"],
        }),
      );

      await expect(wish.validate()).rejects.toThrow();
    });

    it("should allow optional amenities", async () => {
      const wish = new Wish(
        createPropertyWish({
          amenities: [createId(), createId()],
        }),
      );

      await expect(wish.validate()).resolves.toBeUndefined();
    });

    it("should reject duplicate amenities", async () => {
      const amenityId = createId();

      const wish = new Wish(
        createPropertyWish({
          amenities: [amenityId, amenityId],
        }),
      );

      await expect(wish.validate()).rejects.toThrow();
    });

    it("should allow plain object specifications", async () => {
      const wish = new Wish(
        createPropertyWish({
          specifications: {
            bedrooms: 3,
            bathrooms: 2,
            area: 150,
          },
        }),
      );

      await expect(wish.validate()).resolves.toBeUndefined();
    });

    it("should reject non-object specifications", async () => {
      const wish = new Wish(
        createPropertyWish({
          specifications: "invalid",
        }),
      );

      await expect(wish.validate()).rejects.toThrow();
    });

    it("should reject Map specifications", async () => {
      const wish = new Wish(
        createPropertyWish({
          specifications: new Map([["bedrooms", 3]]),
        }),
      );

      await expect(wish.validate()).rejects.toThrow();
    });

    it("should reject null specifications", async () => {
      const wish = new Wish(
        createPropertyWish({
          specifications: null,
        }),
      );

      await expect(wish.validate()).rejects.toThrow();
    });

    it("should reject array specifications", async () => {
      const wish = new Wish(
        createPropertyWish({
          specifications: ["bedrooms", 3],
        }),
      );

      await expect(wish.validate()).rejects.toThrow();
    });

    it("should reject Date specifications", async () => {
      const wish = new Wish(
        createPropertyWish({
          specifications: new Date(),
        }),
      );

      await expect(wish.validate()).rejects.toThrow();
    });

    it("should reject ObjectId specifications", async () => {
      const wish = new Wish(
        createPropertyWish({
          specifications: new mongoose.Types.ObjectId(),
        }),
      );

      await expect(wish.validate()).rejects.toThrow();
    });

    it("should reject service-specific fields", async () => {
      const wish = new Wish({
        ...createPropertyWish(),
        service_mode: "remote",
      });

      await expect(wish.validate()).rejects.toThrow();
    });
  });

  // -------------------------------------
  // 7. Service Wish
  // -------------------------------------

  describe("Service Wish", () => {
    it("should require category_id", async () => {
      const wish = new Wish(createServiceWish({ category_id: undefined }));

      await expect(wish.validate()).rejects.toThrow();
    });

    it("should require classification_id", async () => {
      const wish = new Wish(
        createServiceWish({ classification_id: undefined }),
      );

      await expect(wish.validate()).rejects.toThrow();
    });

    it.each(["at_customer_location", "at_provider_location"])(
      "should require location for %s",
      async (serviceMode) => {
        const wish = new Wish(
          createServiceWish({
            service_mode: serviceMode,
            location: [],
          }),
        );

        await expect(wish.validate()).rejects.toThrow();
      },
    );

    it("should allow remote service without location", async () => {
      const wish = new Wish(
        createServiceWish({
          service_mode: "remote",
          location: [],
        }),
      );

      await expect(wish.validate()).resolves.toBeUndefined();
    });

    it("should allow remote service with location", async () => {
      const wish = new Wish(
        createServiceWish({
          service_mode: "remote",
          location: [createLocation("city")],
        }),
      );

      await expect(wish.validate()).resolves.toBeUndefined();
    });

    it.each(["at_customer_location", "at_provider_location", "remote"])(
      "should accept service mode %s",
      async (serviceMode) => {
        const wish = new Wish(
          createServiceWish({
            service_mode: serviceMode,
            location: serviceMode === "remote" ? [] : [createLocation("city")],
          }),
        );

        await expect(wish.validate()).resolves.toBeUndefined();
      },
    );

    it("should require service_mode", async () => {
      const wish = new Wish(createServiceWish({ service_mode: undefined }));

      await expect(wish.validate()).rejects.toThrow();
    });

    it("should reject an unsupported service_mode", async () => {
      const wish = new Wish(
        createServiceWish({
          service_mode: "hybrid",
        }),
      );

      await expect(wish.validate()).rejects.toThrow();
    });

    it("should reject property-specific fields", async () => {
      const wish = new Wish({
        ...createServiceWish(),
        purposes: ["rent"],
      });

      await expect(wish.validate()).rejects.toThrow();
    });
  });

  // -------------------------------------
  // 8. Expiration and Indexes
  // -------------------------------------

  describe("Expiration", () => {
    it("should require an expiration date", async () => {
      const wishData = createPropertyWish();
      delete wishData.expires_at;

      const wish = new Wish(wishData);

      await expect(wish.validate()).rejects.toMatchObject({
        errors: {
          expires_at: {
            kind: "required",
          },
        },
      });
    });

    it("should accept a valid expiration date", async () => {
      const wish = new Wish(
        createPropertyWish({
          expires_at: new Date("2027-01-01T00:00:00.000Z"),
        }),
      );

      await expect(wish.validate()).resolves.toBeUndefined();
    });

    it("should reject an invalid expiration date", async () => {
      const wish = new Wish(
        createPropertyWish({
          expires_at: "not-a-date",
        }),
      );

      await expect(wish.validate()).rejects.toThrow();
    });
  });

  describe("Renewal", () => {
    it("should default renewal_count to 0", () => {
      const wish = new Wish(createPropertyWish());

      expect(wish.renewal_count).toBe(0);
    });

    it("should default renewed_at to null", () => {
      const wish = new Wish(createPropertyWish());

      expect(wish.renewed_at).toBeNull();
    });

    it("should accept a valid renewal count", async () => {
      const wish = new Wish(createPropertyWish({ renewal_count: 3 }));

      await expect(wish.validate()).resolves.toBeUndefined();
      expect(wish.renewal_count).toBe(3);
    });

    it("should reject a negative renewal count", async () => {
      const wish = new Wish(createPropertyWish({ renewal_count: -1 }));

      await expect(wish.validate()).rejects.toThrow();
    });

    it("should reject a decimal renewal count", async () => {
      const wish = new Wish(createPropertyWish({ renewal_count: 1.5 }));

      await expect(wish.validate()).rejects.toThrow();
    });

    it("should accept a valid renewed_at date", async () => {
      const renewedAt = new Date();

      const wish = new Wish(createPropertyWish({ renewed_at: renewedAt }));

      await expect(wish.validate()).resolves.toBeUndefined();
      expect(wish.renewed_at).toEqual(renewedAt);
    });

    it("should reject a non-numeric renewal count", async () => {
      const wish = new Wish(createPropertyWish({ renewal_count: "invalid" }));

      await expect(wish.validate()).rejects.toThrow();
    });
  });

  describe("Indexes", () => {
    it("should define an index for user and status", () => {
      const indexes = Wish.schema.indexes();

      expect(
        indexes.some(([fields]) => fields.user_id === 1 && fields.status === 1),
      ).toBe(true);
    });

    it("should define an index for wish type and status", () => {
      const indexes = Wish.schema.indexes();

      expect(
        indexes.some(
          ([fields]) => fields.wish_type === 1 && fields.status === 1,
        ),
      ).toBe(true);
    });

    it("should define an index for expiration", () => {
      const indexes = Wish.schema.indexes();

      expect(indexes.some(([fields]) => fields.expires_at === 1)).toBe(true);
    });
  });
});
