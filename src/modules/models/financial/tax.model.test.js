
import mongoose from "mongoose";
import { describe, expect, it } from "vitest";

import Tax from "./tax.model.js";

import {
  CURRENCIES,
  TAX_FIXED_AMOUNT_BASES,
  TAX_RATE_TYPES,
  TAX_TARGETS,
  TAX_TYPES,
} from "./financial.constants.js";

const validPercentageTax = (overrides = {}) => ({
  code: "standard_vat",
  name: "Standard VAT",
  nameAr: "ضريبة القيمة المضافة",
  taxType: TAX_TYPES.VAT,
  rateType: TAX_RATE_TYPES.PERCENTAGE,
  rateBps: 1100,
  ...overrides,
});

const validFixedTax = (overrides = {}) => ({
  code: "fixed_service_tax",
  name: "Fixed Service Tax",
  taxType: TAX_TYPES.CUSTOMS_DUTY,
  rateType: TAX_RATE_TYPES.FIXED,
  amount: 500,
  currency: "USD",
  fixedAmountBasis: TAX_FIXED_AMOUNT_BASES.PER_UNIT,
  ...overrides,
});

describe("Tax Model", () => {
  describe("Schema Defaults", () => {
    it("creates a percentage tax with the expected defaults", async () => {
      const tax = new Tax(validPercentageTax());

      await expect(tax.validate()).resolves.toBeUndefined();

      expect(tax.isActive).toBe(true);
      expect(tax.priority).toBe(0);
      expect(tax.applicableTargets).toEqual([]);
      expect(tax.currency).toBeNull();
      expect(tax.amount).toBeNull();
      expect(tax.fixedAmountBasis).toBeNull();
      expect(tax.effectiveFrom).toBeInstanceOf(Date);
      expect(tax.effectiveUntil).toBeNull();
    });

    it("creates a fixed tax with the expected values", async () => {
      const tax = new Tax(validFixedTax());

      await expect(tax.validate()).resolves.toBeUndefined();

      expect(tax.amount).toBe(500);
      expect(tax.currency).toBe("USD");
      expect(tax.fixedAmountBasis).toBe(
        TAX_FIXED_AMOUNT_BASES.PER_UNIT,
      );
    });

    it("supports all fixed amount bases", async () => {
      const bases = Object.values(TAX_FIXED_AMOUNT_BASES);

      for (const [index, basis] of bases.entries()) {
        const tax = new Tax(
          validFixedTax({
            code: `fixed_tax_${index}`,
            fixedAmountBasis: basis,
          }),
        );

        await expect(tax.validate()).resolves.toBeUndefined();
        expect(tax.fixedAmountBasis).toBe(basis);
      }
    });
  });

  describe("Required Fields", () => {
    it("requires a code", async () => {
      const tax = new Tax(
        validPercentageTax({ code: undefined }),
      );

      await expect(tax.validate()).rejects.toThrow();
    });

    it("requires a name", async () => {
      const tax = new Tax(
        validPercentageTax({ name: undefined }),
      );

      await expect(tax.validate()).rejects.toThrow();
    });

    it("requires a tax type", async () => {
      const tax = new Tax(
        validPercentageTax({ taxType: undefined }),
      );

      await expect(tax.validate()).rejects.toThrow();
    });

    it("requires a rate type", async () => {
      const tax = new Tax(
        validPercentageTax({ rateType: undefined }),
      );

      await expect(tax.validate()).rejects.toThrow();
    });

    it("requires an effective start date", async () => {
      const tax = new Tax(
        validPercentageTax({ effectiveFrom: null }),
      );

      await expect(tax.validate()).rejects.toThrow();
    });
  });

  describe("Code Validation", () => {
    it("normalizes the code to lowercase", async () => {
      const tax = new Tax(
        validPercentageTax({ code: "STANDARD_VAT" }),
      );

      await tax.validate();

      expect(tax.code).toBe("standard_vat");
    });

    it.each([
      "123_tax",
      "_tax",
      "tax-name",
      "tax name",
      "tax.name",
    ])("rejects an invalid code: %s", async (code) => {
      const tax = new Tax(validPercentageTax({ code }));

      await expect(tax.validate()).rejects.toThrow();
    });

    it("rejects a code longer than 80 characters", async () => {
      const tax = new Tax(
        validPercentageTax({ code: `a${"b".repeat(80)}` }),
      );

      await expect(tax.validate()).rejects.toThrow();
    });
  });

  describe("Tax Type Validation", () => {
    it.each(Object.values(TAX_TYPES))(
      "accepts tax type %s",
      async (taxType) => {
        const tax = new Tax(
          validPercentageTax({ taxType }),
        );

        await expect(tax.validate()).resolves.toBeUndefined();
      },
    );

    it("rejects an unsupported tax type", async () => {
      const tax = new Tax(
        validPercentageTax({ taxType: "unsupported_tax" }),
      );

      await expect(tax.validate()).rejects.toThrow();
    });
  });

  describe("Rate Type Validation", () => {
    it("accepts percentage rate type", async () => {
      const tax = new Tax(validPercentageTax());

      await expect(tax.validate()).resolves.toBeUndefined();
    });

    it("accepts fixed rate type", async () => {
      const tax = new Tax(validFixedTax());

      await expect(tax.validate()).resolves.toBeUndefined();
    });

    it("rejects an unsupported rate type", async () => {
      const tax = new Tax(
        validPercentageTax({ rateType: "unsupported" }),
      );

      await expect(tax.validate()).rejects.toThrow();
    });
  });

  describe("Percentage Tax Validation", () => {
    it("requires rateBps", async () => {
      const tax = new Tax(
        validPercentageTax({ rateBps: null }),
      );

      await expect(tax.validate()).rejects.toThrow();
    });

    it("rejects a fixed amount", async () => {
      const tax = new Tax(
        validPercentageTax({ amount: 500 }),
      );

      await expect(tax.validate()).rejects.toThrow();
    });

    it("rejects a currency", async () => {
      const tax = new Tax(
        validPercentageTax({ currency: "USD" }),
      );

      await expect(tax.validate()).rejects.toThrow();
    });

    it("rejects a fixed amount basis", async () => {
      const tax = new Tax(
        validPercentageTax({
          fixedAmountBasis: TAX_FIXED_AMOUNT_BASES.PER_UNIT,
        }),
      );

      await expect(tax.validate()).rejects.toThrow();
    });

    it("rejects zero rate", async () => {
      const tax = new Tax(
        validPercentageTax({ rateBps: 0 }),
      );

      await expect(tax.validate()).rejects.toThrow();
    });

    it("rejects negative rate", async () => {
      const tax = new Tax(
        validPercentageTax({ rateBps: -100 }),
      );

      await expect(tax.validate()).rejects.toThrow();
    });

    it("rejects fractional rate", async () => {
      const tax = new Tax(
        validPercentageTax({ rateBps: 125.5 }),
      );

      await expect(tax.validate()).rejects.toThrow();
    });

    it("accepts a rate above 10000 basis points", async () => {
      const tax = new Tax(
        validPercentageTax({ rateBps: 15000 }),
      );

      await expect(tax.validate()).resolves.toBeUndefined();
    });
  });

  describe("Fixed Tax Validation", () => {
    it("requires an amount", async () => {
      const tax = new Tax(
        validFixedTax({ amount: null }),
      );

      await expect(tax.validate()).rejects.toThrow();
    });

    it("requires a currency", async () => {
      const tax = new Tax(
        validFixedTax({ currency: null }),
      );

      await expect(tax.validate()).rejects.toThrow();
    });

    it("requires a fixed amount basis", async () => {
      const tax = new Tax(
        validFixedTax({ fixedAmountBasis: null }),
      );

      await expect(tax.validate()).rejects.toThrow();
    });

    it("rejects a percentage rate", async () => {
      const tax = new Tax(
        validFixedTax({ rateBps: 1000 }),
      );

      await expect(tax.validate()).rejects.toThrow();
    });

    it("rejects zero amount", async () => {
      const tax = new Tax(
        validFixedTax({ amount: 0 }),
      );

      await expect(tax.validate()).rejects.toThrow();
    });

    it("rejects negative amount", async () => {
      const tax = new Tax(
        validFixedTax({ amount: -100 }),
      );

      await expect(tax.validate()).rejects.toThrow();
    });

    it("rejects fractional amount", async () => {
      const tax = new Tax(
        validFixedTax({ amount: 100.5 }),
      );

      await expect(tax.validate()).rejects.toThrow();
    });

    it.each(CURRENCIES)(
      "accepts currency %s",
      async (currency) => {
        const tax = new Tax(
          validFixedTax({ currency }),
        );

        await expect(tax.validate()).resolves.toBeUndefined();
      },
    );

    it("rejects an unsupported currency", async () => {
      const tax = new Tax(
        validFixedTax({ currency: "EUR" }),
      );

      await expect(tax.validate()).rejects.toThrow();
    });

    it("normalizes currency to uppercase", async () => {
      const tax = new Tax(
        validFixedTax({ currency: "usd" }),
      );

      await tax.validate();

      expect(tax.currency).toBe("USD");
    });
  });

  describe("Applicable Targets", () => {
    it.each(Object.values(TAX_TARGETS))(
      "accepts target %s",
      async (target) => {
        const tax = new Tax(
          validPercentageTax({
            applicableTargets: [target],
          }),
        );

        await expect(tax.validate()).resolves.toBeUndefined();
      },
    );

    it("supports multiple applicable targets", async () => {
      const tax = new Tax(
        validPercentageTax({
          applicableTargets: [
            TAX_TARGETS.PROPERTY_LISTING,
            TAX_TARGETS.SERVICE,
          ],
        }),
      );

      await expect(tax.validate()).resolves.toBeUndefined();
    });

    it("rejects unsupported targets", async () => {
      const tax = new Tax(
        validPercentageTax({
          applicableTargets: ["unsupported_target"],
        }),
      );

      await expect(tax.validate()).rejects.toThrow();
    });

    it("rejects duplicate targets", async () => {
      const tax = new Tax(
        validPercentageTax({
          applicableTargets: [
            TAX_TARGETS.SERVICE,
            TAX_TARGETS.SERVICE,
          ],
        }),
      );

      await expect(tax.validate()).rejects.toThrow();
    });
  });

  describe("Jurisdiction Validation", () => {
    it("accepts a valid country code", async () => {
      const tax = new Tax(
        validPercentageTax({
          jurisdiction: {
            countryCode: "LB",
          },
        }),
      );

      await expect(tax.validate()).resolves.toBeUndefined();
    });

    it("normalizes country code to uppercase", async () => {
      const tax = new Tax(
        validPercentageTax({
          jurisdiction: {
            countryCode: "lb",
          },
        }),
      );

      await tax.validate();

      expect(tax.jurisdiction.countryCode).toBe("LB");
    });

    it("accepts region and city", async () => {
      const tax = new Tax(
        validPercentageTax({
          jurisdiction: {
            countryCode: "LB",
            region: "Mount Lebanon",
            city: "Baabda",
          },
        }),
      );

      await expect(tax.validate()).resolves.toBeUndefined();
    });

    it.each(["L", "LBN", "123", "Lebanon"])(
      "rejects an invalid country code: %s",
      async (countryCode) => {
        const tax = new Tax(
          validPercentageTax({
            jurisdiction: { countryCode },
          }),
        );

        await expect(tax.validate()).rejects.toThrow();
      },
    );

  });

  describe("Priority Validation", () => {
    it("accepts zero priority", async () => {
      const tax = new Tax(
        validPercentageTax({ priority: 0 }),
      );

      await expect(tax.validate()).resolves.toBeUndefined();
    });

    it("accepts a positive integer priority", async () => {
      const tax = new Tax(
        validPercentageTax({ priority: 10 }),
      );

      await expect(tax.validate()).resolves.toBeUndefined();
    });

    it("rejects negative priority", async () => {
      const tax = new Tax(
        validPercentageTax({ priority: -1 }),
      );

      await expect(tax.validate()).rejects.toThrow();
    });

    it("rejects fractional priority", async () => {
      const tax = new Tax(
        validPercentageTax({ priority: 1.5 }),
      );

      await expect(tax.validate()).rejects.toThrow();
    });
  });

  describe("Effective Dates", () => {
    it("accepts a valid effective date range", async () => {
      const tax = new Tax(
        validPercentageTax({
          effectiveFrom: new Date("2026-01-01"),
          effectiveUntil: new Date("2027-01-01"),
        }),
      );

      await expect(tax.validate()).resolves.toBeUndefined();
    });

    it("rejects an end date earlier than the start date", async () => {
      const tax = new Tax(
        validPercentageTax({
          effectiveFrom: new Date("2026-06-01"),
          effectiveUntil: new Date("2026-01-01"),
        }),
      );

      await expect(tax.validate()).rejects.toThrow();
    });

    it("rejects an end date equal to the start date", async () => {
      const date = new Date("2026-01-01");

      const tax = new Tax(
        validPercentageTax({
          effectiveFrom: date,
          effectiveUntil: date,
        }),
      );

      await expect(tax.validate()).rejects.toThrow();
    });

    it("allows an open-ended tax definition", async () => {
      const tax = new Tax(
        validPercentageTax({
          effectiveUntil: null,
        }),
      );

      await expect(tax.validate()).resolves.toBeUndefined();
    });
  });

  describe("Metadata and Status", () => {
    it("accepts metadata", async () => {
      const tax = new Tax(
        validPercentageTax({
          metadata: {
            source: "admin",
            reference: "internal-policy-01",
          },
        }),
      );

      await expect(tax.validate()).resolves.toBeUndefined();
    });

    it("allows deactivating a tax", async () => {
      const tax = new Tax(
        validPercentageTax({ isActive: false }),
      );

      await expect(tax.validate()).resolves.toBeUndefined();

      expect(tax.isActive).toBe(false);
    });

    it("rejects an unknown root field", () => {
      expect(
        () =>
          new Tax(
            validPercentageTax({
              unknownField: "value",
            }),
          ),
      ).toThrow(mongoose.Error.StrictModeError);
    });
  });

  describe("Schema Indexes", () => {
    it("defines a unique index for tax code", () => {
      const indexes = Tax.schema.indexes();

      const codeIndex = indexes.find(
        ([fields]) =>
          fields.code === 1 &&
          Object.keys(fields).length === 1,
      );

      expect(codeIndex).toBeDefined();
      expect(codeIndex[1].unique).toBe(true);
    });

    it("defines an active tax lookup index", () => {
      const indexes = Tax.schema.indexes();

      expect(
        indexes.some(
          ([fields]) =>
            fields.isActive === 1 &&
            fields.taxType === 1 &&
            fields.effectiveFrom === 1 &&
            fields.effectiveUntil === 1,
        ),
      ).toBe(true);
    });

    it("defines an applicable targets lookup index", () => {
      const indexes = Tax.schema.indexes();

      expect(
        indexes.some(
          ([fields]) =>
            fields.applicableTargets === 1 &&
            fields.isActive === 1,
        ),
      ).toBe(true);
    });

    it("defines a jurisdiction lookup index", () => {
      const indexes = Tax.schema.indexes();

      expect(
        indexes.some(
          ([fields]) =>
            fields["jurisdiction.countryCode"] === 1 &&
            fields["jurisdiction.region"] === 1 &&
            fields["jurisdiction.city"] === 1,
        ),
      ).toBe(true);
    });
  });
});
