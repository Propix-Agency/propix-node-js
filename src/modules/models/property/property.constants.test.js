import { describe, expect, it } from "vitest";

import {
  PROPERTY_TAXONOMY,
  PROPERTY_CATEGORIES,
  PROPERTY_AMENITIES,
  PROPERTY_AMENITY_KEYS,
  PROPERTY_PURPOSES,
  PROPERTY_PURPOSE_LABELS,
  PROPERTY_AVAILABILITY,
  PROPERTY_AVAILABILITY_LABELS,
  PROPERTY_BILLING_PERIODS,
  isValidPropertyCategory,
  isValidPropertyClassification,
  isValidPropertyAmenity,
  isValidPropertyPurpose,
} from "./property.constants.js";


describe("Property Constants", () => {
  describe("PROPERTY_TAXONOMY", () => {
    it("should define at least one property category", () => {
      expect(PROPERTY_CATEGORIES.length).toBeGreaterThan(0);
    });

    it("should provide a label and classifications for every category", () => {
      for (const category of PROPERTY_CATEGORIES) {
        expect(PROPERTY_TAXONOMY[category].label).toBeTruthy();

        expect(
          Object.keys(PROPERTY_TAXONOMY[category].classifications).length
        ).toBeGreaterThan(0);
      }
    });

    it("should include the expected main categories", () => {
      expect(PROPERTY_CATEGORIES).toEqual(
        expect.arrayContaining([
          "residential",
          "commercial",
          "industrial",
          "agricultural",
          "land",
          "mixed_use",
        ])
      );
    });
  });


  describe("Property Categories", () => {
    it("should accept valid categories", () => {
      expect(isValidPropertyCategory("residential")).toBe(true);
      expect(isValidPropertyCategory("commercial")).toBe(true);
    });

    it("should reject invalid categories", () => {
      expect(isValidPropertyCategory("unknown")).toBe(false);
      expect(isValidPropertyCategory("")).toBe(false);
      expect(isValidPropertyCategory(null)).toBe(false);
    });
  });


  describe("Property Classifications", () => {
    it("should accept a classification belonging to its category", () => {
      expect(
        isValidPropertyClassification("residential", "apartment")
      ).toBe(true);

      expect(
        isValidPropertyClassification("commercial", "shop")
      ).toBe(true);
    });

    it("should reject a classification belonging to another category", () => {
      expect(
        isValidPropertyClassification("residential", "shop")
      ).toBe(false);
    });

    it("should reject unknown categories and classifications", () => {
      expect(
        isValidPropertyClassification("unknown", "apartment")
      ).toBe(false);

      expect(
        isValidPropertyClassification("residential", "unknown")
      ).toBe(false);
    });

    it("should allow the same classification key in different categories", () => {
      expect(
        isValidPropertyClassification("agricultural", "agricultural_land")
      ).toBe(true);

      expect(
        isValidPropertyClassification("land", "agricultural_land")
      ).toBe(true);
    });
  });


  describe("Property Amenities", () => {
    it("should define valid amenity labels", () => {
      expect(PROPERTY_AMENITY_KEYS.length).toBeGreaterThan(0);

      for (const amenity of PROPERTY_AMENITY_KEYS) {
        expect(PROPERTY_AMENITIES[amenity]).toBeTruthy();
      }
    });

    it("should accept valid amenities", () => {
      expect(isValidPropertyAmenity("solar_power")).toBe(true);
      expect(isValidPropertyAmenity("parking")).toBe(true);
    });

    it("should reject invalid amenities", () => {
      expect(isValidPropertyAmenity("swimming_pool")).toBe(false);
      expect(isValidPropertyAmenity("unknown")).toBe(false);
    });
  });


  describe("Property Purposes", () => {
    it("should define labels for every purpose", () => {
      for (const purpose of PROPERTY_PURPOSES) {
        expect(PROPERTY_PURPOSE_LABELS[purpose]).toBeTruthy();
      }
    });

    it("should accept all supported purposes", () => {
      expect(isValidPropertyPurpose("sale")).toBe(true);
      expect(isValidPropertyPurpose("rent")).toBe(true);
      expect(isValidPropertyPurpose("investment")).toBe(true);
      expect(isValidPropertyPurpose("auction")).toBe(true);
    });

    it("should reject unsupported purposes", () => {
      expect(isValidPropertyPurpose("exchange")).toBe(false);
      expect(isValidPropertyPurpose("")).toBe(false);
    });
  });


  describe("Property Availability", () => {
    it("should define labels for every availability status", () => {
      for (const status of PROPERTY_AVAILABILITY) {
        expect(PROPERTY_AVAILABILITY_LABELS[status]).toBeTruthy();
      }
    });

    it("should include the supported availability statuses", () => {
      expect(PROPERTY_AVAILABILITY).toEqual([
        "available",
        "unavailable",
      ]);
    });
  });


  describe("Property Billing Periods", () => {
    it("should define the supported billing periods", () => {
      expect(PROPERTY_BILLING_PERIODS).toEqual([
        "daily",
        "weekly",
        "monthly",
        "yearly",
      ]);
    });
  });
});
