
import mongoose from "mongoose";
import { describe, expect, it } from "vitest";

import CouponAssignment, {
  COUPON_ASSIGNMENT_STATUSES,
} from "./couponAssignment.model.js";

const { Types } = mongoose;

const objectId = () => new Types.ObjectId();

const validAssignment = (overrides = {}) =>
  new CouponAssignment({
    coupon: objectId(),
    user: objectId(),
    grantedQuantity: 5,
    remainingQuantity: 5,
    reservedQuantity: 0,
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

describe("CouponAssignment Model", () => {
  describe("Schema Validation", () => {
    it("accepts a valid assignment", async () => {
      const assignment = validAssignment();

      await expect(assignment.validate()).resolves.toBeUndefined();
    });

    it("requires a coupon reference", async () => {
      await expectInvalid(
        validAssignment({ coupon: null }),
        "coupon",
      );
    });

    it("requires a user reference", async () => {
      await expectInvalid(
        validAssignment({ user: null }),
        "user",
      );
    });

    it("requires granted quantity", async () => {
      await expectInvalid(
        validAssignment({ grantedQuantity: null }),
        "grantedQuantity",
      );
    });

    it("requires remaining quantity", async () => {
      await expectInvalid(
        validAssignment({ remainingQuantity: null }),
        "remainingQuantity",
      );
    });

    it("rejects zero granted quantity", async () => {
      await expectInvalid(
        validAssignment({ grantedQuantity: 0 }),
        "grantedQuantity",
      );
    });

    it("rejects negative granted quantity", async () => {
      await expectInvalid(
        validAssignment({ grantedQuantity: -1 }),
        "grantedQuantity",
      );
    });

    it("rejects fractional granted quantity", async () => {
      await expectInvalid(
        validAssignment({ grantedQuantity: 1.5 }),
        "grantedQuantity",
      );
    });

    it("rejects negative remaining quantity", async () => {
      await expectInvalid(
        validAssignment({ remainingQuantity: -1 }),
        "remainingQuantity",
      );
    });

    it("rejects fractional remaining quantity", async () => {
      await expectInvalid(
        validAssignment({ remainingQuantity: 1.5 }),
        "remainingQuantity",
      );
    });

    it("rejects remaining quantity greater than granted quantity", async () => {
      await expectInvalid(
        validAssignment({
          grantedQuantity: 5,
          remainingQuantity: 6,
        }),
        "remainingQuantity",
      );
    });

    it("accepts zero remaining quantity", async () => {
      const assignment = validAssignment({
        grantedQuantity: 5,
        remainingQuantity: 0,
      });

      await expect(assignment.validate()).resolves.toBeUndefined();
    });

    it("accepts a partially consumed assignment", async () => {
      const assignment = validAssignment({
        grantedQuantity: 5,
        remainingQuantity: 2,
      });

      await expect(assignment.validate()).resolves.toBeUndefined();
    });

    it("rejects an unsupported status", async () => {
      await expectInvalid(
        validAssignment({ status: "expired" }),
        "status",
      );
    });

    it("accepts an active assignment", async () => {
      const assignment = validAssignment({
        status: COUPON_ASSIGNMENT_STATUSES.ACTIVE,
      });

      await expect(assignment.validate()).resolves.toBeUndefined();
    });

    it("requires revokedAt for revoked assignments", async () => {
      await expectInvalid(
        validAssignment({
          status: COUPON_ASSIGNMENT_STATUSES.REVOKED,
          revokedAt: null,
        }),
        "revokedAt",
      );
    });

    it("accepts a revoked assignment with a revocation date", async () => {
      const assignment = validAssignment({
        status: COUPON_ASSIGNMENT_STATUSES.REVOKED,
        revokedAt: new Date(),
      });

      await expect(assignment.validate()).resolves.toBeUndefined();
    });

    it("rejects revocation details on an active assignment", async () => {
      await expectInvalid(
        validAssignment({
          revokedAt: new Date(),
        }),
        "status",
      );
    });

    it("rejects an expiration date before or equal to validFrom", async () => {
      const validFrom = new Date("2026-12-20T10:00:00.000Z");

      await expectInvalid(
        validAssignment({
          validFrom,
          validUntil: new Date("2026-12-20T10:00:00.000Z"),
        }),
        "validUntil",
      );
    });

    it("accepts an expiration date after validFrom", async () => {
      const validFrom = new Date("2026-12-20T10:00:00.000Z");

      const assignment = validAssignment({
        validFrom,
        validUntil: new Date("2026-12-21T10:00:00.000Z"),
      });

      await expect(assignment.validate()).resolves.toBeUndefined();
    });

    it("allows an assignment without an expiration date", async () => {
      const assignment = validAssignment({
        validUntil: null,
      });

      await expect(assignment.validate()).resolves.toBeUndefined();
    });
  });

  describe("Schema Configuration", () => {
    it("uses the CouponAssignment model name", () => {
      expect(CouponAssignment.modelName).toBe("CouponAssignment");
    });

    it("uses timestamps", () => {
      expect(CouponAssignment.schema.options.timestamps).toBe(true);
    });

    it("uses strict throw mode", () => {
      expect(CouponAssignment.schema.options.strict).toBe("throw");
    });

    it("has an index for finding available user assignments", () => {
      const index = CouponAssignment.schema.indexes().find(
        ([fields]) =>
          fields.coupon === 1 &&
          fields.user === 1 &&
          fields.status === 1 &&
          fields.validUntil === 1 &&
          fields.assignedAt === 1,
      );

      expect(index).toBeDefined();
    });

    it("has an index for listing user assignments", () => {
      const index = CouponAssignment.schema.indexes().find(
        ([fields]) =>
          fields.user === 1 &&
          fields.status === 1 &&
          fields.assignedAt === -1,
      );

      expect(index).toBeDefined();
    });

    it("makes grant ownership and original quantity immutable", () => {
      const immutableFields = [
        "coupon",
        "user",
        "grantedQuantity",
        "assignedAt",
        "validFrom",
        "assignedBy",
      ];

      for (const field of immutableFields) {
        expect(
          CouponAssignment.schema.path(field).options.immutable,
        ).toBe(true);
      }
    });
  });

  it("defaults reserved quantity to zero", () => {
    const assignment = validAssignment();

    expect(assignment.reservedQuantity).toBe(0);
  });

  it("requires reserved quantity", async () => {
    await expectInvalid(
      validAssignment({ reservedQuantity: null }),
      "reservedQuantity",
    );
  });

  it("accepts zero reserved quantity", async () => {
    const assignment = validAssignment({
      grantedQuantity: 5,
      remainingQuantity: 5,
      reservedQuantity: 0,
    });

    await expect(assignment.validate()).resolves.toBeUndefined();
  });

  it("accepts a partially reserved assignment", async () => {
    const assignment = validAssignment({
      grantedQuantity: 5,
      remainingQuantity: 3,
      reservedQuantity: 2,
    });

    await expect(assignment.validate()).resolves.toBeUndefined();
  });

  it("rejects negative reserved quantity", async () => {
    await expectInvalid(
      validAssignment({ reservedQuantity: -1 }),
      "reservedQuantity",
    );
  });

  it("rejects fractional reserved quantity", async () => {
    await expectInvalid(
      validAssignment({ reservedQuantity: 1.5 }),
      "reservedQuantity",
    );
  });

  it("rejects reserved quantity exceeding granted quantity", async () => {
    await expectInvalid(
      validAssignment({
        grantedQuantity: 5,
        remainingQuantity: 0,
        reservedQuantity: 6,
      }),
      "reservedQuantity",
    );
  });

  it("rejects remaining and reserved quantities exceeding granted quantity", async () => {
    await expectInvalid(
      validAssignment({
        grantedQuantity: 5,
        remainingQuantity: 4,
        reservedQuantity: 2,
      }),
      "reservedQuantity",
    );
  });

  it("accepts a fully reserved assignment", async () => {
    const assignment = validAssignment({
      grantedQuantity: 5,
      remainingQuantity: 0,
      reservedQuantity: 5,
    });

    await expect(assignment.validate()).resolves.toBeUndefined();
  });

  it("accepts a fully redeemed assignment", async () => {
    const assignment = validAssignment({
      grantedQuantity: 5,
      remainingQuantity: 0,
      reservedQuantity: 0,
    });

    await expect(assignment.validate()).resolves.toBeUndefined();
  });
});
