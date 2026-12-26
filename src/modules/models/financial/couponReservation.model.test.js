
import mongoose from "mongoose";
import { describe, expect, it } from "vitest";

import CouponReservation, {
  COUPON_RESERVATION_STATUSES,
} from "./couponReservation.model.js";

const { Types } = mongoose;

const objectId = () => new Types.ObjectId();

const validReservation = (overrides = {}) =>
  new CouponReservation({
    coupon: objectId(),
    couponAssignment: objectId(),
    user: objectId(),
    invoice: objectId(),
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

describe("CouponReservation Model", () => {
  describe("Schema Validation", () => {
    it("accepts a valid reservation", async () => {
      const reservation = validReservation();

      await expect(
        reservation.validate(),
      ).resolves.toBeUndefined();
    });

    it("requires a coupon reference", async () => {
      await expectInvalid(
        validReservation({ coupon: null }),
        "coupon",
      );
    });

    it("requires a coupon assignment reference", async () => {
      await expectInvalid(
        validReservation({ couponAssignment: null }),
        "couponAssignment",
      );
    });

    it("requires a user reference", async () => {
      await expectInvalid(
        validReservation({ user: null }),
        "user",
      );
    });

    it("requires an invoice reference", async () => {
      await expectInvalid(
        validReservation({ invoice: null }),
        "invoice",
      );
    });

    it("rejects an unsupported status", async () => {
      await expectInvalid(
        validReservation({ status: "pending" }),
        "status",
      );
    });
  });

  describe("Reservation Status", () => {
    it("defaults to reserved status", () => {
      const reservation = validReservation();

      expect(reservation.status).toBe(
        COUPON_RESERVATION_STATUSES.RESERVED,
      );
    });

    it("accepts a reserved reservation without redemption or release details", async () => {
      const reservation = validReservation({
        status: COUPON_RESERVATION_STATUSES.RESERVED,
      });

      await expect(
        reservation.validate(),
      ).resolves.toBeUndefined();
    });

    it("rejects redemption details on a reserved reservation", async () => {
      await expectInvalid(
        validReservation({
          redeemedAt: new Date(),
        }),
        "status",
      );
    });

    it("rejects release details on a reserved reservation", async () => {
      await expectInvalid(
        validReservation({
          releasedAt: new Date(),
        }),
        "status",
      );
    });

    it("rejects a release reason on a reserved reservation", async () => {
      await expectInvalid(
        validReservation({
          releaseReason: "Invoice cancelled",
        }),
        "status",
      );
    });

    it("accepts a redeemed reservation with a redemption date", async () => {
      const reservedAt = new Date("2026-12-20T10:00:00.000Z");

      const reservation = validReservation({
        status: COUPON_RESERVATION_STATUSES.REDEEMED,
        reservedAt,
        redeemedAt: new Date("2026-12-20T11:00:00.000Z"),
      });

      await expect(
        reservation.validate(),
      ).resolves.toBeUndefined();
    });

    it("requires redeemedAt for redeemed reservations", async () => {
      await expectInvalid(
        validReservation({
          status: COUPON_RESERVATION_STATUSES.REDEEMED,
          redeemedAt: null,
        }),
        "redeemedAt",
      );
    });

    it("rejects redemption before reservation date", async () => {
      await expectInvalid(
        validReservation({
          status: COUPON_RESERVATION_STATUSES.REDEEMED,
          reservedAt: new Date("2026-12-20T12:00:00.000Z"),
          redeemedAt: new Date("2026-12-20T11:00:00.000Z"),
        }),
        "redeemedAt",
      );
    });

    it("rejects release details on redeemed reservations", async () => {
      await expectInvalid(
        validReservation({
          status: COUPON_RESERVATION_STATUSES.REDEEMED,
          redeemedAt: new Date(),
          releasedAt: new Date(),
        }),
        "status",
      );
    });

    it("accepts a released reservation with date and reason", async () => {
      const reservedAt = new Date("2026-12-20T10:00:00.000Z");

      const reservation = validReservation({
        status: COUPON_RESERVATION_STATUSES.RELEASED,
        reservedAt,
        releasedAt: new Date("2026-12-20T11:00:00.000Z"),
        releaseReason: "Invoice cancelled",
      });

      await expect(
        reservation.validate(),
      ).resolves.toBeUndefined();
    });

    it("requires releasedAt for released reservations", async () => {
      await expectInvalid(
        validReservation({
          status: COUPON_RESERVATION_STATUSES.RELEASED,
          releasedAt: null,
          releaseReason: "Invoice cancelled",
        }),
        "releasedAt",
      );
    });

    it("requires releaseReason for released reservations", async () => {
      await expectInvalid(
        validReservation({
          status: COUPON_RESERVATION_STATUSES.RELEASED,
          releasedAt: new Date(),
          releaseReason: null,
        }),
        "releaseReason",
      );
    });

    it("rejects an empty release reason", async () => {
      await expectInvalid(
        validReservation({
          status: COUPON_RESERVATION_STATUSES.RELEASED,
          releasedAt: new Date(),
          releaseReason: "   ",
        }),
        "releaseReason",
      );
    });

    it("rejects release before reservation date", async () => {
      await expectInvalid(
        validReservation({
          status: COUPON_RESERVATION_STATUSES.RELEASED,
          reservedAt: new Date("2026-12-20T12:00:00.000Z"),
          releasedAt: new Date("2026-12-20T11:00:00.000Z"),
          releaseReason: "Invoice cancelled",
        }),
        "releasedAt",
      );
    });

    it("rejects redemption details on released reservations", async () => {
      await expectInvalid(
        validReservation({
          status: COUPON_RESERVATION_STATUSES.RELEASED,
          releasedAt: new Date(),
          releaseReason: "Invoice cancelled",
          redeemedAt: new Date(),
        }),
        "status",
      );
    });

    it("rejects release details on reserved reservations when all are present", async () => {
      await expectInvalid(
        validReservation({
          status: COUPON_RESERVATION_STATUSES.RESERVED,
          releasedAt: new Date(),
          releaseReason: "Invoice cancelled",
        }),
        "status",
      );
    });
  });

  describe("Schema Configuration", () => {
    it("uses the CouponReservation model name", () => {
      expect(CouponReservation.modelName).toBe(
        "CouponReservation",
      );
    });

    it("uses timestamps", () => {
      expect(
        CouponReservation.schema.options.timestamps,
      ).toBe(true);
    });

    it("disables versionKey", () => {
      expect(
        CouponReservation.schema.options.versionKey,
      ).toBe(false);
    });

    it("uses strict throw mode", () => {
      expect(
        CouponReservation.schema.options.strict,
      ).toBe("throw");
    });

    it("rejects unknown fields", () => {
      expect(
        () =>
          new CouponReservation({
            coupon: objectId(),
            couponAssignment: objectId(),
            user: objectId(),
            invoice: objectId(),
            unknownField: "unexpected",
          }),
      ).toThrow(mongoose.Error.StrictModeError);
    });

    it("defaults reservedAt to the current date", () => {
      const before = new Date();
      const reservation = validReservation();
      const after = new Date();

      expect(reservation.reservedAt).toBeInstanceOf(Date);
      expect(reservation.reservedAt.getTime()).toBeGreaterThanOrEqual(
        before.getTime(),
      );
      expect(reservation.reservedAt.getTime()).toBeLessThanOrEqual(
        after.getTime(),
      );
    });

    it("defaults redeemedAt and releasedAt to null", () => {
      const reservation = validReservation();

      expect(reservation.redeemedAt).toBeNull();
      expect(reservation.releasedAt).toBeNull();
      expect(reservation.releaseReason).toBeNull();
    });
  });

  describe("Immutable Fields", () => {
    it("makes reservation references and reservedAt immutable", () => {
      const immutableFields = [
        "coupon",
        "couponAssignment",
        "user",
        "invoice",
        "reservedAt",
      ];

      for (const field of immutableFields) {
        expect(
          CouponReservation.schema.path(field).options.immutable,
        ).toBe(true);
      }
    });
  });

  describe("Indexes", () => {
    it("defines a unique invoice index", () => {
      const index = CouponReservation.schema.indexes().find(
        ([fields, options]) =>
          fields.invoice === 1 &&
          options.unique === true &&
          options.name === "coupon_reservation_invoice_unique",
      );

      expect(index).toBeDefined();
    });

    it("defines an assignment reservation history index", () => {
      const index = CouponReservation.schema.indexes().find(
        ([fields]) =>
          fields.couponAssignment === 1 &&
          fields.status === 1 &&
          fields.reservedAt === -1,
      );

      expect(index).toBeDefined();
    });

    it("defines a user reservation history index", () => {
      const index = CouponReservation.schema.indexes().find(
        ([fields]) =>
          fields.user === 1 &&
          fields.status === 1 &&
          fields.reservedAt === -1,
      );

      expect(index).toBeDefined();
    });
  });
});
