
import { describe, expect, it } from "vitest";

import mongoose from "mongoose";

import {
  PRICING_INTERVALS,
  PRICING_TARGETS,
  PRICING_TYPES,
} from "./financial.constants.js";

import Pricing from "./pricing.model.js";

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

describe("Pricing model", () => {
  it("accepts a valid fixed pricing rule", async () => {
    const pricing = new Pricing({
      code: "property-listing-fixed",
      name: "Property listing",
      target: PRICING_TARGETS.PROPERTY_LISTING,
      type: PRICING_TYPES.FIXED,
      amount: 500,
      currency: "USD",
      interval: PRICING_INTERVALS.ONE_TIME,
    });

    await expect(pricing.validate()).resolves.toBeUndefined();
  });

  it("requires amount for fixed pricing", async () => {
    const pricing = new Pricing({
      code: "fixed-without-amount",
      name: "Fixed pricing",
      target: PRICING_TARGETS.SERVICE,
      type: PRICING_TYPES.FIXED,
    });

    await expectInvalid(pricing, "amount");
  });

  it("rejects percentage rate on fixed pricing", async () => {
    const pricing = new Pricing({
      code: "fixed-with-rate",
      name: "Fixed pricing",
      target: PRICING_TARGETS.SERVICE,
      type: PRICING_TYPES.FIXED,
      amount: 500,
      rateBps: 1000,
    });

    await expectInvalid(pricing, "rateBps");
  });

  it("requires rateBps for percentage pricing", async () => {
    const pricing = new Pricing({
      code: "percentage-without-rate",
      name: "Percentage pricing",
      target: PRICING_TARGETS.PROPERTY_LISTING,
      type: PRICING_TYPES.PERCENTAGE,
    });

    await expectInvalid(pricing, "rateBps");
  });

  it("rejects a minimum amount greater than the maximum", async () => {
    const pricing = new Pricing({
      code: "invalid-range",
      name: "Invalid range",
      target: PRICING_TARGETS.SERVICE,
      type: PRICING_TYPES.FIXED,
      amount: 100,
      minimumAmount: 500,
      maximumAmount: 200,
    });

    await expectInvalid(pricing, "maximumAmount");
  });

  it("rejects an end date earlier than the start date", async () => {
    const pricing = new Pricing({
      code: "invalid-effective-period",
      name: "Invalid period",
      target: PRICING_TARGETS.SERVICE,
      type: PRICING_TYPES.FIXED,
      amount: 100,
      effectiveFrom: new Date("2026-02-01"),
      effectiveUntil: new Date("2026-01-01"),
    });

    await expectInvalid(pricing, "effectiveUntil");
  });

  it("accepts fixed pricing for a subscription plan", async () => {
  const pricing = new Pricing({
    code: "subscription-plan-fixed",
    name: "Subscription plan",
    target: PRICING_TARGETS.SUBSCRIPTION_PLAN,
    type: PRICING_TYPES.FIXED,
    amount: 1500,
    currency: "USD",
    interval: PRICING_INTERVALS.MONTHLY,
  });

  await expect(pricing.validate()).resolves.toBeUndefined();
});

it("rejects percentage pricing for a subscription plan", async () => {
  const pricing = new Pricing({
    code: "subscription-plan-percentage",
    name: "Subscription plan",
    target: PRICING_TARGETS.SUBSCRIPTION_PLAN,
    type: PRICING_TYPES.PERCENTAGE,
    rateBps: 1000,
    interval: PRICING_INTERVALS.MONTHLY,
  });

  await expectInvalid(pricing, "type");
});
});
