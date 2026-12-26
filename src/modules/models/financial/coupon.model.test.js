
import { describe, expect, it } from "vitest";

import mongoose from "mongoose";

import {
  COUPON_TYPES,
  PRICING_TARGETS,
} from "./financial.constants.js";

import Coupon from "./coupon.model.js";

const expectInvalid = async (document, path) => {
  try {
    await document.validate();
    throw new Error("Expected document validation to fail.");
  } catch (error) {
    expect(error).toBeInstanceOf(mongoose.Error.ValidationError);

    if (path) {
      expect(error.errors[path]).toBeDefined();
    }
  }
};

describe("Coupon model", () => {
  it("accepts a valid percentage coupon", async () => {
    const coupon = new Coupon({
      code: "PROP10",
      type: COUPON_TYPES.PERCENTAGE,
      discountRateBps: 1000,
      validFrom: new Date("2026-01-01"),
      applicableTargets: [PRICING_TARGETS.PROPERTY_LISTING],
    });

    await expect(coupon.validate()).resolves.toBeUndefined();
  });

  it("requires a percentage rate for percentage coupons", async () => {
    const coupon = new Coupon({
      code: "NO-RATE",
      type: COUPON_TYPES.PERCENTAGE,
      validFrom: new Date(),
    });

    await expectInvalid(coupon, "discountRateBps");
  });

  it("rejects a fixed amount on a percentage coupon", async () => {
    const coupon = new Coupon({
      code: "MIXED-COUPON",
      type: COUPON_TYPES.PERCENTAGE,
      discountRateBps: 1000,
      discountAmount: 500,
      validFrom: new Date(),
    });

    await expectInvalid(coupon, "discountAmount");
  });

  it("requires a fixed amount for fixed coupons", async () => {
    const coupon = new Coupon({
      code: "FIXED-NO-AMOUNT",
      type: COUPON_TYPES.FIXED,
      validFrom: new Date(),
    });

    await expectInvalid(coupon, "discountAmount");
  });

  it("rejects usageCount greater than usageLimit", async () => {
    const coupon = new Coupon({
      code: "OVERUSED",
      type: COUPON_TYPES.PERCENTAGE,
      discountRateBps: 1000,
      validFrom: new Date(),
      usageLimit: 5,
      usageCount: 6,
    });

    await expectInvalid(coupon, "usageCount");
  });

  it("rejects an invalid validity period", async () => {
    const coupon = new Coupon({
      code: "EXPIRED-BEFORE-START",
      type: COUPON_TYPES.PERCENTAGE,
      discountRateBps: 1000,
      validFrom: new Date("2026-03-01"),
      validUntil: new Date("2026-02-01"),
    });

    await expectInvalid(coupon, "validUntil");
  });


  it("defaults reservedUsageCount to zero", () => {
    const coupon = new Coupon({
      code: "DEFAULT-RESERVED",
      type: COUPON_TYPES.PERCENTAGE,
      discountRateBps: 1000,
      validFrom: new Date(),
    });

    expect(coupon.reservedUsageCount).toBe(0);
  });

  it("accepts a coupon with unlimited usage", async () => {
    const coupon = new Coupon({
      code: "UNLIMITED",
      type: COUPON_TYPES.PERCENTAGE,
      discountRateBps: 1000,
      usageLimit: null,
      usageCount: 100,
      reservedUsageCount: 50,
      validFrom: new Date(),
    });

    await expect(coupon.validate()).resolves.toBeUndefined();
  });

  it("accepts usageCount and reservedUsageCount within the limit", async () => {
    const coupon = new Coupon({
      code: "WITHIN-LIMIT",
      type: COUPON_TYPES.PERCENTAGE,
      discountRateBps: 1000,
      usageLimit: 10,
      usageCount: 4,
      reservedUsageCount: 6,
      validFrom: new Date(),
    });

    await expect(coupon.validate()).resolves.toBeUndefined();
  });

  it("rejects usageCount and reservedUsageCount exceeding the limit", async () => {
    const coupon = new Coupon({
      code: "OVER-ALLOCATED",
      type: COUPON_TYPES.PERCENTAGE,
      discountRateBps: 1000,
      usageLimit: 10,
      usageCount: 6,
      reservedUsageCount: 5,
      validFrom: new Date(),
    });

    await expectInvalid(coupon, "reservedUsageCount");
  });

  it("rejects a negative reservedUsageCount", async () => {
    const coupon = new Coupon({
      code: "NEGATIVE-RESERVED",
      type: COUPON_TYPES.PERCENTAGE,
      discountRateBps: 1000,
      reservedUsageCount: -1,
      validFrom: new Date(),
    });

    await expectInvalid(coupon, "reservedUsageCount");
  });

  it("rejects a fractional reservedUsageCount", async () => {
    const coupon = new Coupon({
      code: "FRACTIONAL-RESERVED",
      type: COUPON_TYPES.PERCENTAGE,
      discountRateBps: 1000,
      reservedUsageCount: 1.5,
      validFrom: new Date(),
    });

    await expectInvalid(coupon, "reservedUsageCount");
  });

  it("rejects a fractional usageCount", async () => {
    const coupon = new Coupon({
      code: "FRACTIONAL-USAGE",
      type: COUPON_TYPES.PERCENTAGE,
      discountRateBps: 1000,
      usageCount: 1.5,
      validFrom: new Date(),
    });

    await expectInvalid(coupon, "usageCount");
  });

  it("rejects a fractional usageLimit", async () => {
    const coupon = new Coupon({
      code: "FRACTIONAL-LIMIT",
      type: COUPON_TYPES.PERCENTAGE,
      discountRateBps: 1000,
      usageLimit: 10.5,
      validFrom: new Date(),
    });

    await expectInvalid(coupon, "usageLimit");
  });

});
