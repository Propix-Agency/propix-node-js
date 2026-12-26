import mongoose from "mongoose";
import { describe, expect, it } from "vitest";

import CouponRedemption from "./couponRedemption.model.js";

const { Types } = mongoose;

const objectId = () => new Types.ObjectId();

const validRedemption = (overrides = {}) =>
  new CouponRedemption({
    coupon: objectId(),
    couponAssignment: objectId(),
    couponReservation: objectId(),
    user: objectId(),
     invoice: objectId(),
    payment: objectId(),
    couponCode: "PROP10",
    discount: {
      amount: 1000,
      currency: "USD",
    },

    ...overrides,
  });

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

describe("CouponRedemption Model", () => {
  describe("Schema Validation", () => {
    it("accepts a valid coupon redemption", async () => {
      const redemption = validRedemption();

      await expect(redemption.validate()).resolves.toBeUndefined();
    });

    it("requires a coupon reference", async () => {
      const redemption = validRedemption({
        coupon: null,
      });

      await expectInvalid(redemption, "coupon");
    });

    it("requires a user reference", async () => {
      const redemption = validRedemption({
        user: null,
      });

      await expectInvalid(redemption, "user");
    });

    it("requires an invoice reference", async () => {
      const redemption = validRedemption({
        invoice: null,
      });

      await expectInvalid(redemption, "invoice");
    });

    it("requires a payment reference", async () => {
      const redemption = validRedemption({
        payment: null,
      });

      await expectInvalid(redemption, "payment");
    });

    it("requires a coupon code", async () => {
      const redemption = validRedemption({
        couponCode: null,
      });

      await expectInvalid(redemption, "couponCode");
    });

    it("requires a discount", async () => {
      const redemption = validRedemption({
        discount: null,
      });

      await expectInvalid(redemption, "discount");
    });

    it("rejects a zero discount", async () => {
      const redemption = validRedemption({
        discount: {
          amount: 0,
          currency: "USD",
        },
      });

      await expectInvalid(redemption, "discount");
    });

    it("rejects a negative discount", async () => {
      const redemption = validRedemption({
        discount: {
          amount: -100,
          currency: "USD",
        },
      });

      await expectInvalid(redemption, "discount");
    });

    it("rejects an invalid discount amount", async () => {
      const redemption = validRedemption({
        discount: {
          amount: 10.5,
          currency: "USD",
        },
      });

      await expectInvalid(redemption, "discount.amount");
    });

    it("rejects an invalid currency", async () => {
      const redemption = validRedemption({
        discount: {
          amount: 100,
          currency: "INVALID",
        },
      });

      await expectInvalid(redemption, "discount.currency");
    });

    it("requires a coupon assignment reference", async () => {
      const redemption = validRedemption({
        couponAssignment: null,
      });

      await expectInvalid(redemption, "couponAssignment");
    });

    it("requires a coupon reservation reference", async () => {
      const redemption = validRedemption({
        couponReservation: null,
      });

      await expectInvalid(redemption, "couponReservation");
    });
  });

  describe("Schema Configuration", () => {
    it("uses the CouponRedemption model name", () => {
      expect(CouponRedemption.modelName).toBe("CouponRedemption");
    });

    it("has a unique invoice index", () => {
      const index = CouponRedemption.schema
        .indexes()
        .find(
          ([fields, options]) =>
            Object.keys(fields).length === 1 &&
            fields.invoice === 1 &&
            options.unique === true,
        );

      expect(index).toBeDefined();
    });

    it("has a unique payment index", () => {
      const index = CouponRedemption.schema
        .indexes()
        .find(
          ([fields, options]) =>
            fields.payment === 1 && options.unique === true,
        );

      expect(index).toBeDefined();
    });

    it("has a coupon and user history index", () => {
      const index = CouponRedemption.schema
        .indexes()
        .find(
          ([fields]) =>
            fields.coupon === 1 &&
            fields.user === 1 &&
            fields.redeemedAt === -1,
        );

      expect(index).toBeDefined();
    });

    it("makes redemption references immutable", () => {
      const immutableFields = [
        "coupon",
        "couponAssignment",
        "couponReservation",
        "user",
        "invoice",
        "payment",
        "couponCode",
        "discount",
        "redeemedAt",
      ];

      for (const field of immutableFields) {
        expect(CouponRedemption.schema.path(field).options.immutable).toBe(
          true,
        );
      }
    });
  });
});
