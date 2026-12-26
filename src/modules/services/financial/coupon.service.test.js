import mongoose from "mongoose";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { PAYMENT_STATUSES } from "../../models/financial/financial.constants.js";

const mocks = vi.hoisted(() => ({
  couponFindById: vi.fn(),
  couponFindOneAndUpdate: vi.fn(),

  assignmentFindOne: vi.fn(),
  assignmentFindOneAndUpdate: vi.fn(),

  reservationFindOne: vi.fn(),
  reservationFindOneAndUpdate: vi.fn(),
  reservationCreate: vi.fn(),

  redemptionFindOne: vi.fn(),
  redemptionCreate: vi.fn(),
}));

vi.mock("../../models/financial/coupon.model.js", () => ({
  default: {
    findById: mocks.couponFindById,
    findOneAndUpdate: mocks.couponFindOneAndUpdate,
  },
}));

vi.mock("../../models/financial/couponAssignment.model.js", () => ({
  default: {
    findOne: mocks.assignmentFindOne,
    findOneAndUpdate: mocks.assignmentFindOneAndUpdate,
  },
  COUPON_ASSIGNMENT_STATUSES: {
    ACTIVE: "active",
    REVOKED: "revoked",
  },
}));

vi.mock("../../models/financial/couponReservation.model.js", () => ({
  default: {
    findOne: mocks.reservationFindOne,
    findOneAndUpdate: mocks.reservationFindOneAndUpdate,
    create: mocks.reservationCreate,
  },
  COUPON_RESERVATION_STATUSES: {
    RESERVED: "reserved",
    REDEEMED: "redeemed",
    RELEASED: "released",
  },
}));

vi.mock("../../models/financial/couponRedemption.model.js", () => ({
  default: {
    findOne: mocks.redemptionFindOne,
    create: mocks.redemptionCreate,
  },
}));

import {
  redeemCouponForInvoice,
  releaseCouponReservation,
  reserveCouponForInvoice,
} from "./coupon.service.js";

const { Types } = mongoose;

const objectId = () => new Types.ObjectId();

const createSession = () => ({
  inTransaction: vi.fn(() => true),
});

const createFixture = () => {
  const couponId = objectId();
  const assignmentId = objectId();
  const reservationId = objectId();
  const userId = objectId();
  const invoiceId = objectId();
  const paymentId = objectId();

  const session = createSession();

  const invoice = {
    _id: invoiceId,
    user: userId,
    coupon: couponId,
    couponSnapshot: {
      code: "PROP10",
      type: "percentage",
      discountRateBps: 1000,
    },
    discount: {
      amount: 1000,
      currency: "USD",
    },
    currency: "USD",
    amountPaid: {
      amount: 0,
      currency: "USD",
    },
  };

  const payment = {
    _id: paymentId,
    invoice: invoiceId,
    user: userId,
    status: PAYMENT_STATUSES.SUCCEEDED,
  };

  const coupon = {
    _id: couponId,
    code: "PROP10",
    currency: "USD",
    usageCount: 0,
    reservedUsageCount: 0,
    usageLimit: 10,
  };

  const assignment = {
    _id: assignmentId,
    coupon: couponId,
    user: userId,
    status: "active",
    grantedQuantity: 3,
    remainingQuantity: 2,
    reservedQuantity: 0,
  };

  const reservation = {
    _id: reservationId,
    coupon: couponId,
    couponAssignment: assignmentId,
    user: userId,
    invoice: invoiceId,
    status: "reserved",
  };

  const redemption = {
    _id: objectId(),
    coupon: couponId,
    couponAssignment: assignmentId,
    couponReservation: reservationId,
    user: userId,
    invoice: invoiceId,
    payment: paymentId,
    couponCode: "PROP10",
    discount: {
      amount: 1000,
      currency: "USD",
    },
  };

  return {
    couponId,
    assignmentId,
    reservationId,
    userId,
    invoiceId,
    paymentId,
    session,
    invoice,
    payment,
    coupon,
    assignment,
    reservation,
    redemption,
  };
};

// -----------------------------------------------------------------------------
// Query helpers
// -----------------------------------------------------------------------------

function mockSessionQuery(mock, result) {
  mock.mockReturnValue({
    session: vi.fn().mockResolvedValue(result),
  });
}

function mockSortedSessionQuery(mock, result) {
  const session = vi.fn().mockResolvedValue(result);
  const sort = vi.fn().mockReturnValue({ session });

  mock.mockReturnValue({ sort });

  return { sort, session };
}

function mockSuccessfulReservation(fixture) {
  mockSessionQuery(mocks.reservationFindOne, fixture.reservation);
}

function mockSuccessfulRedemption(fixture) {
  mocks.redemptionCreate.mockResolvedValue([fixture.redemption]);
}

function mockSuccessfulAssignmentUpdate(fixture) {
  mocks.assignmentFindOneAndUpdate.mockResolvedValue({
    ...fixture.assignment,
    remainingQuantity: 1,
    reservedQuantity: 1,
  });
}

function mockSuccessfulCouponUpdate(fixture) {
  mocks.couponFindOneAndUpdate.mockResolvedValue({
    ...fixture.coupon,
    reservedUsageCount: 1,
  });
}

// -----------------------------------------------------------------------------
// Tests
// -----------------------------------------------------------------------------

describe("Coupon Service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // ===========================================================================
  // Shared transaction validation
  // ===========================================================================

  describe("Transaction validation", () => {
    it.each([
      ["reserveCouponForInvoice", reserveCouponForInvoice],
      ["redeemCouponForInvoice", redeemCouponForInvoice],
      ["releaseCouponReservation", releaseCouponReservation],
    ])("%s requires an active transaction", async (_, operation) => {
      const fixture = createFixture();

      fixture.session.inTransaction.mockReturnValue(false);

      const args =
        operation === reserveCouponForInvoice
          ? { invoice: fixture.invoice, session: fixture.session }
          : operation === redeemCouponForInvoice
            ? {
                invoice: fixture.invoice,
                payment: fixture.payment,
                session: fixture.session,
              }
            : {
                invoice: fixture.invoice,
                session: fixture.session,
                reason: "invoice_voided",
              };

      await expect(operation(args)).rejects.toMatchObject({
        statusCode: 500,
        code: "TRANSACTION_NOT_ACTIVE",
      });
    });
  });

  // ===========================================================================
  // Reservation
  // ===========================================================================

  describe("reserveCouponForInvoice", () => {
    it("returns null when the invoice has no coupon", async () => {
      const fixture = createFixture();

      fixture.invoice.coupon = null;

      await expect(
        reserveCouponForInvoice({
          invoice: fixture.invoice,
          session: fixture.session,
        }),
      ).resolves.toBeNull();

      expect(mocks.reservationFindOne).not.toHaveBeenCalled();
      expect(mocks.assignmentFindOne).not.toHaveBeenCalled();
    });

    it("rejects an unsaved invoice", async () => {
      const fixture = createFixture();

      fixture.invoice._id = null;

      await expect(
        reserveCouponForInvoice({
          invoice: fixture.invoice,
          session: fixture.session,
        }),
      ).rejects.toMatchObject({
        code: "INVOICE_ID_REQUIRED",
      });
    });

    it("returns an existing active reservation without reserving again", async () => {
      const fixture = createFixture();

      mockSessionQuery(mocks.reservationFindOne, fixture.reservation);

      const result = await reserveCouponForInvoice({
        invoice: fixture.invoice,
        session: fixture.session,
      });

      expect(result).toBe(fixture.reservation);

      expect(mocks.couponFindById).not.toHaveBeenCalled();
      expect(mocks.assignmentFindOne).not.toHaveBeenCalled();
      expect(mocks.assignmentFindOneAndUpdate).not.toHaveBeenCalled();
      expect(mocks.couponFindOneAndUpdate).not.toHaveBeenCalled();
      expect(mocks.reservationCreate).not.toHaveBeenCalled();
    });

    it("rejects an already redeemed reservation", async () => {
      const fixture = createFixture();

      mockSessionQuery(mocks.reservationFindOne, {
        ...fixture.reservation,
        status: "redeemed",
      });

      await expect(
        reserveCouponForInvoice({
          invoice: fixture.invoice,
          session: fixture.session,
        }),
      ).rejects.toMatchObject({
        code: "COUPON_ALREADY_REDEEMED",
      });
    });

    it("rejects a previously released reservation", async () => {
      const fixture = createFixture();

      mockSessionQuery(mocks.reservationFindOne, {
        ...fixture.reservation,
        status: "released",
      });

      await expect(
        reserveCouponForInvoice({
          invoice: fixture.invoice,
          session: fixture.session,
        }),
      ).rejects.toMatchObject({
        code: "COUPON_RESERVATION_ALREADY_RELEASED",
      });
    });

    it("rejects when the coupon no longer exists", async () => {
      const fixture = createFixture();

      mockSessionQuery(mocks.reservationFindOne, null);
      mockSessionQuery(mocks.couponFindById, null);

      await expect(
        reserveCouponForInvoice({
          invoice: fixture.invoice,
          session: fixture.session,
        }),
      ).rejects.toMatchObject({
        code: "COUPON_NOT_FOUND",
      });

      expect(mocks.assignmentFindOne).not.toHaveBeenCalled();
    });

    it("selects the oldest eligible assignment using FIFO ordering", async () => {
      const fixture = createFixture();

      mockSessionQuery(mocks.reservationFindOne, null);
      mockSessionQuery(mocks.couponFindById, fixture.coupon);

      const query = mockSortedSessionQuery(
        mocks.assignmentFindOne,
        fixture.assignment,
      );

      mockSuccessfulAssignmentUpdate(fixture);
      mockSuccessfulCouponUpdate(fixture);

      mocks.reservationCreate.mockResolvedValue([fixture.reservation]);

      await reserveCouponForInvoice({
        invoice: fixture.invoice,
        session: fixture.session,
      });

      expect(query.sort).toHaveBeenCalledWith({
        assignedAt: 1,
        _id: 1,
      });
    });

    it("rejects when no eligible assignment exists", async () => {
      const fixture = createFixture();

      mockSessionQuery(mocks.reservationFindOne, null);
      mockSessionQuery(mocks.couponFindById, fixture.coupon);

      mockSortedSessionQuery(mocks.assignmentFindOne, null);

      await expect(
        reserveCouponForInvoice({
          invoice: fixture.invoice,
          session: fixture.session,
        }),
      ).rejects.toMatchObject({
        code: "COUPON_ASSIGNMENT_NOT_AVAILABLE",
      });

      expect(mocks.assignmentFindOneAndUpdate).not.toHaveBeenCalled();
      expect(mocks.couponFindOneAndUpdate).not.toHaveBeenCalled();
    });

    it("decreases available quantity and increases reserved quantity", async () => {
      const fixture = createFixture();

      mockSessionQuery(mocks.reservationFindOne, null);
      mockSessionQuery(mocks.couponFindById, fixture.coupon);

      mockSortedSessionQuery(mocks.assignmentFindOne, fixture.assignment);

      mockSuccessfulAssignmentUpdate(fixture);
      mockSuccessfulCouponUpdate(fixture);

      mocks.reservationCreate.mockResolvedValue([fixture.reservation]);

      await reserveCouponForInvoice({
        invoice: fixture.invoice,
        session: fixture.session,
      });

      expect(mocks.assignmentFindOneAndUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          _id: fixture.assignmentId,
          coupon: fixture.couponId,
          user: fixture.userId,
          status: "active",
          remainingQuantity: { $gte: 1 },
        }),
        {
          $inc: {
            remainingQuantity: -1,
            reservedQuantity: 1,
          },
        },
        expect.objectContaining({
          returnDocument: "after",
          session: fixture.session,
        }),
      );
    });

    it("reserves one global campaign usage slot", async () => {
      const fixture = createFixture();

      mockSessionQuery(mocks.reservationFindOne, null);
      mockSessionQuery(mocks.couponFindById, fixture.coupon);

      mockSortedSessionQuery(mocks.assignmentFindOne, fixture.assignment);

      mockSuccessfulAssignmentUpdate(fixture);
      mockSuccessfulCouponUpdate(fixture);

      mocks.reservationCreate.mockResolvedValue([fixture.reservation]);

      await reserveCouponForInvoice({
        invoice: fixture.invoice,
        session: fixture.session,
      });

      expect(mocks.couponFindOneAndUpdate).toHaveBeenCalledWith(
        {
          _id: fixture.couponId,
          $expr: {
            $lt: [
              {
                $add: ["$usageCount", "$reservedUsageCount"],
              },
              "$usageLimit",
            ],
          },
        },
        {
          $inc: {
            reservedUsageCount: 1,
          },
        },
        expect.objectContaining({
          returnDocument: "after",
          session: fixture.session,
        }),
      );
    });

    it("supports campaigns without a global usage limit", async () => {
      const fixture = createFixture();

      fixture.coupon.usageLimit = null;

      mockSessionQuery(mocks.reservationFindOne, null);
      mockSessionQuery(mocks.couponFindById, fixture.coupon);

      mockSortedSessionQuery(mocks.assignmentFindOne, fixture.assignment);

      mockSuccessfulAssignmentUpdate(fixture);
      mockSuccessfulCouponUpdate(fixture);

      mocks.reservationCreate.mockResolvedValue([fixture.reservation]);

      await reserveCouponForInvoice({
        invoice: fixture.invoice,
        session: fixture.session,
      });

      expect(mocks.couponFindOneAndUpdate).toHaveBeenCalledWith(
        {
          _id: fixture.couponId,
        },
        {
          $inc: {
            reservedUsageCount: 1,
          },
        },
        expect.objectContaining({
          session: fixture.session,
        }),
      );
    });

    it("rejects when the campaign limit has been reached", async () => {
      const fixture = createFixture();

      mockSessionQuery(mocks.reservationFindOne, null);
      mockSessionQuery(mocks.couponFindById, fixture.coupon);

      mockSortedSessionQuery(mocks.assignmentFindOne, fixture.assignment);

      mockSuccessfulAssignmentUpdate(fixture);

      mocks.couponFindOneAndUpdate.mockResolvedValue(null);

      await expect(
        reserveCouponForInvoice({
          invoice: fixture.invoice,
          session: fixture.session,
        }),
      ).rejects.toMatchObject({
        code: "COUPON_USAGE_LIMIT_REACHED",
      });

      expect(mocks.reservationCreate).not.toHaveBeenCalled();
    });

    it("rejects when assignment quantity changes before atomic reservation", async () => {
      const fixture = createFixture();

      mockSessionQuery(mocks.reservationFindOne, null);
      mockSessionQuery(mocks.couponFindById, fixture.coupon);

      mockSortedSessionQuery(mocks.assignmentFindOne, fixture.assignment);

      mocks.assignmentFindOneAndUpdate.mockResolvedValue(null);

      await expect(
        reserveCouponForInvoice({
          invoice: fixture.invoice,
          session: fixture.session,
        }),
      ).rejects.toMatchObject({
        code: "COUPON_ASSIGNMENT_QUANTITY_UNAVAILABLE",
      });

      expect(mocks.couponFindOneAndUpdate).not.toHaveBeenCalled();
      expect(mocks.reservationCreate).not.toHaveBeenCalled();
    });

    it("creates a reservation linked to the invoice and assignment", async () => {
      const fixture = createFixture();

      mockSessionQuery(mocks.reservationFindOne, null);
      mockSessionQuery(mocks.couponFindById, fixture.coupon);

      mockSortedSessionQuery(mocks.assignmentFindOne, fixture.assignment);

      mockSuccessfulAssignmentUpdate(fixture);
      mockSuccessfulCouponUpdate(fixture);

      mocks.reservationCreate.mockResolvedValue([fixture.reservation]);

      const result = await reserveCouponForInvoice({
        invoice: fixture.invoice,
        session: fixture.session,
      });

      expect(result).toBe(fixture.reservation);

      expect(mocks.reservationCreate).toHaveBeenCalledWith(
        [
          expect.objectContaining({
            coupon: fixture.couponId,
            couponAssignment: fixture.assignmentId,
            user: fixture.userId,
            invoice: fixture.invoiceId,
            status: "reserved",
          }),
        ],
        {
          session: fixture.session,
        },
      );
    });
  });

  // ===========================================================================
  // Redemption
  // ===========================================================================

  describe("redeemCouponForInvoice", () => {
    it("returns null when the invoice has no coupon", async () => {
      const fixture = createFixture();

      fixture.invoice.coupon = null;

      await expect(
        redeemCouponForInvoice({
          invoice: fixture.invoice,
          payment: fixture.payment,
          session: fixture.session,
        }),
      ).resolves.toBeNull();

      expect(mocks.reservationFindOne).not.toHaveBeenCalled();
    });

    it("rejects a payment that does not belong to the invoice", async () => {
      const fixture = createFixture();

      fixture.payment.invoice = objectId();

      await expect(
        redeemCouponForInvoice({
          invoice: fixture.invoice,
          payment: fixture.payment,
          session: fixture.session,
        }),
      ).rejects.toMatchObject({
        code: "PAYMENT_INVOICE_MISMATCH",
      });
    });

    it("rejects a payment belonging to another user", async () => {
      const fixture = createFixture();

      fixture.payment.user = objectId();

      await expect(
        redeemCouponForInvoice({
          invoice: fixture.invoice,
          payment: fixture.payment,
          session: fixture.session,
        }),
      ).rejects.toMatchObject({
        code: "PAYMENT_USER_MISMATCH",
      });
    });

    it("rejects a missing coupon snapshot", async () => {
      const fixture = createFixture();

      fixture.invoice.couponSnapshot = null;

      await expect(
        redeemCouponForInvoice({
          invoice: fixture.invoice,
          payment: fixture.payment,
          session: fixture.session,
        }),
      ).rejects.toMatchObject({
        code: "COUPON_SNAPSHOT_REQUIRED",
      });
    });

    it("rejects an invalid invoice discount", async () => {
      const fixture = createFixture();

      fixture.invoice.discount.amount = 0;

      await expect(
        redeemCouponForInvoice({
          invoice: fixture.invoice,
          payment: fixture.payment,
          session: fixture.session,
        }),
      ).rejects.toMatchObject({
        code: "INVALID_INVOICE_COUPON_DISCOUNT",
      });
    });

    it("rejects when no reservation exists", async () => {
      const fixture = createFixture();

      mockSessionQuery(mocks.reservationFindOne, null);

      await expect(
        redeemCouponForInvoice({
          invoice: fixture.invoice,
          payment: fixture.payment,
          session: fixture.session,
        }),
      ).rejects.toMatchObject({
        code: "COUPON_RESERVATION_NOT_FOUND",
      });
    });

    it("returns an existing redemption without consuming another use", async () => {
      const fixture = createFixture();

      mockSuccessfulReservation(fixture);

      mockSessionQuery(mocks.redemptionFindOne, fixture.redemption);

      const result = await redeemCouponForInvoice({
        invoice: fixture.invoice,
        payment: fixture.payment,
        session: fixture.session,
      });

      expect(result).toBe(fixture.redemption);

      expect(mocks.couponFindById).not.toHaveBeenCalled();
      expect(mocks.assignmentFindOneAndUpdate).not.toHaveBeenCalled();
      expect(mocks.couponFindOneAndUpdate).not.toHaveBeenCalled();
      expect(mocks.reservationFindOneAndUpdate).not.toHaveBeenCalled();
      expect(mocks.redemptionCreate).not.toHaveBeenCalled();
    });

    it("rejects a released reservation", async () => {
      const fixture = createFixture();

      mockSessionQuery(mocks.reservationFindOne, {
        ...fixture.reservation,
        status: "released",
      });

      mockSessionQuery(mocks.redemptionFindOne, null);

      await expect(
        redeemCouponForInvoice({
          invoice: fixture.invoice,
          payment: fixture.payment,
          session: fixture.session,
        }),
      ).rejects.toMatchObject({
        code: "COUPON_RESERVATION_ALREADY_RELEASED",
      });
    });

    it("rejects when the coupon no longer exists", async () => {
      const fixture = createFixture();

      mockSuccessfulReservation(fixture);
      mockSessionQuery(mocks.redemptionFindOne, null);
      mockSessionQuery(mocks.couponFindById, null);

      await expect(
        redeemCouponForInvoice({
          invoice: fixture.invoice,
          payment: fixture.payment,
          session: fixture.session,
        }),
      ).rejects.toMatchObject({
        code: "COUPON_NOT_FOUND",
      });
    });

    it("rejects a coupon code that differs from the invoice snapshot", async () => {
      const fixture = createFixture();

      mockSuccessfulReservation(fixture);
      mockSessionQuery(mocks.redemptionFindOne, null);

      mockSessionQuery(mocks.couponFindById, {
        ...fixture.coupon,
        code: "OTHER",
      });

      await expect(
        redeemCouponForInvoice({
          invoice: fixture.invoice,
          payment: fixture.payment,
          session: fixture.session,
        }),
      ).rejects.toMatchObject({
        code: "COUPON_CODE_MISMATCH",
      });
    });

    it("consumes the reserved assignment quantity", async () => {
      const fixture = createFixture();

      mockSuccessfulReservation(fixture);
      mockSessionQuery(mocks.redemptionFindOne, null);
      mockSessionQuery(mocks.couponFindById, fixture.coupon);

      mockSuccessfulAssignmentUpdate(fixture);
      mockSuccessfulCouponUpdate(fixture);

      mockSessionQuery(mocks.reservationFindOneAndUpdate, {
        ...fixture.reservation,
        status: "redeemed",
      });

      mockSuccessfulRedemption(fixture);

      await redeemCouponForInvoice({
        invoice: fixture.invoice,
        payment: fixture.payment,
        session: fixture.session,
      });

      expect(mocks.assignmentFindOneAndUpdate).toHaveBeenCalledWith(
        {
          _id: fixture.assignmentId,
          coupon: fixture.couponId,
          user: fixture.userId,
          reservedQuantity: { $gte: 1 },
        },
        {
          $inc: {
            reservedQuantity: -1,
          },
        },
        expect.objectContaining({
          returnDocument: "after",
          session: fixture.session,
        }),
      );
    });

    it("converts reserved campaign usage into redeemed usage", async () => {
      const fixture = createFixture();

      mockSuccessfulReservation(fixture);
      mockSessionQuery(mocks.redemptionFindOne, null);
      mockSessionQuery(mocks.couponFindById, fixture.coupon);

      mockSuccessfulAssignmentUpdate(fixture);
      mockSuccessfulCouponUpdate(fixture);

      mockSessionQuery(mocks.reservationFindOneAndUpdate, {
        ...fixture.reservation,
        status: "redeemed",
      });

      mockSuccessfulRedemption(fixture);

      await redeemCouponForInvoice({
        invoice: fixture.invoice,
        payment: fixture.payment,
        session: fixture.session,
      });

      expect(mocks.couponFindOneAndUpdate).toHaveBeenCalledWith(
        {
          _id: fixture.couponId,
          reservedUsageCount: { $gte: 1 },
        },
        {
          $inc: {
            reservedUsageCount: -1,
            usageCount: 1,
          },
        },
        expect.objectContaining({
          returnDocument: "after",
          session: fixture.session,
        }),
      );
    });

    it("marks the reservation as redeemed", async () => {
      const fixture = createFixture();

      mockSuccessfulReservation(fixture);
      mockSessionQuery(mocks.redemptionFindOne, null);
      mockSessionQuery(mocks.couponFindById, fixture.coupon);

      mockSuccessfulAssignmentUpdate(fixture);
      mockSuccessfulCouponUpdate(fixture);

      mockSessionQuery(mocks.reservationFindOneAndUpdate, {
        ...fixture.reservation,
        status: "redeemed",
      });

      mockSuccessfulRedemption(fixture);

      await redeemCouponForInvoice({
        invoice: fixture.invoice,
        payment: fixture.payment,
        session: fixture.session,
      });

      expect(mocks.reservationFindOneAndUpdate).toHaveBeenCalledWith(
        {
          _id: fixture.reservationId,
          status: "reserved",
        },
        {
          $set: {
            status: "redeemed",
            redeemedAt: expect.any(Date),
          },
        },
        expect.objectContaining({
          returnDocument: "after",
          session: fixture.session,
        }),
      );
    });

    it("creates a redemption linked to the reservation and payment", async () => {
      const fixture = createFixture();

      mockSuccessfulReservation(fixture);
      mockSessionQuery(mocks.redemptionFindOne, null);
      mockSessionQuery(mocks.couponFindById, fixture.coupon);

      mockSuccessfulAssignmentUpdate(fixture);
      mockSuccessfulCouponUpdate(fixture);

      mockSessionQuery(mocks.reservationFindOneAndUpdate, {
        ...fixture.reservation,
        status: "redeemed",
      });

      mockSuccessfulRedemption(fixture);

      const result = await redeemCouponForInvoice({
        invoice: fixture.invoice,
        payment: fixture.payment,
        session: fixture.session,
      });

      expect(result).toBe(fixture.redemption);

      expect(mocks.redemptionCreate).toHaveBeenCalledWith(
        [
          expect.objectContaining({
            coupon: fixture.couponId,
            couponAssignment: fixture.assignmentId,
            couponReservation: fixture.reservationId,
            user: fixture.userId,
            invoice: fixture.invoiceId,
            payment: fixture.paymentId,
            couponCode: "PROP10",
            discount: {
              amount: 1000,
              currency: "USD",
            },
          }),
        ],
        {
          session: fixture.session,
        },
      );
    });

    it.each(
      Object.values(PAYMENT_STATUSES).filter(
        (status) => status !== PAYMENT_STATUSES.SUCCEEDED,
      ),
    )("rejects payment status %s", async (status) => {
      const fixture = createFixture();

      fixture.payment.status = status;

      await expect(
        redeemCouponForInvoice({
          invoice: fixture.invoice,
          payment: fixture.payment,
          session: fixture.session,
        }),
      ).rejects.toMatchObject({
        statusCode: 409,
        code: "PAYMENT_NOT_SUCCEEDED",
      });

      expect(mocks.reservationFindOne).not.toHaveBeenCalled();
      expect(mocks.couponFindById).not.toHaveBeenCalled();
    });
  });

  // ===========================================================================
  // Release
  // ===========================================================================

  describe("releaseCouponReservation", () => {
    it("returns null when the invoice has no coupon", async () => {
      const fixture = createFixture();

      fixture.invoice.coupon = null;

      await expect(
        releaseCouponReservation({
          invoice: fixture.invoice,
          session: fixture.session,
          reason: "invoice_voided",
        }),
      ).resolves.toBeNull();

      expect(mocks.reservationFindOne).not.toHaveBeenCalled();
    });

    it("rejects a missing release reason", async () => {
      const fixture = createFixture();

      await expect(
        releaseCouponReservation({
          invoice: fixture.invoice,
          session: fixture.session,
        }),
      ).rejects.toMatchObject({
        code: "INVALID_COUPON_RELEASE_REASON",
      });
    });

    it("rejects a release reason longer than 200 characters", async () => {
      const fixture = createFixture();

      await expect(
        releaseCouponReservation({
          invoice: fixture.invoice,
          session: fixture.session,
          reason: "x".repeat(201),
        }),
      ).rejects.toMatchObject({
        code: "INVALID_COUPON_RELEASE_REASON",
      });
    });

    it("rejects when no reservation exists", async () => {
      const fixture = createFixture();

      mockSessionQuery(mocks.reservationFindOne, null);

      await expect(
        releaseCouponReservation({
          invoice: fixture.invoice,
          session: fixture.session,
          reason: "invoice_voided",
        }),
      ).rejects.toMatchObject({
        code: "COUPON_RESERVATION_NOT_FOUND",
      });
    });

    it("returns an already released reservation without restoring quantity again", async () => {
      const fixture = createFixture();

      const releasedReservation = {
        ...fixture.reservation,
        status: "released",
      };

      mockSessionQuery(mocks.reservationFindOne, releasedReservation);

      const result = await releaseCouponReservation({
        invoice: fixture.invoice,
        session: fixture.session,
        reason: "invoice_voided",
      });

      expect(result).toBe(releasedReservation);

      expect(mocks.assignmentFindOneAndUpdate).not.toHaveBeenCalled();
      expect(mocks.couponFindOneAndUpdate).not.toHaveBeenCalled();
      expect(mocks.reservationFindOneAndUpdate).not.toHaveBeenCalled();
    });

    it("rejects a redeemed reservation", async () => {
      const fixture = createFixture();

      mockSessionQuery(mocks.reservationFindOne, {
        ...fixture.reservation,
        status: "redeemed",
      });

      await expect(
        releaseCouponReservation({
          invoice: fixture.invoice,
          session: fixture.session,
          reason: "invoice_voided",
        }),
      ).rejects.toMatchObject({
        code: "COUPON_RESERVATION_ALREADY_REDEEMED",
      });
    });

    it("restores the assignment's available quantity", async () => {
      const fixture = createFixture();

      mockSuccessfulReservation(fixture);
      mockSuccessfulAssignmentUpdate(fixture);
      mockSuccessfulCouponUpdate(fixture);

      mockSessionQuery(mocks.reservationFindOneAndUpdate, {
        ...fixture.reservation,
        status: "released",
      });

      await releaseCouponReservation({
        invoice: fixture.invoice,
        session: fixture.session,
        reason: "invoice_voided",
      });

      expect(mocks.assignmentFindOneAndUpdate).toHaveBeenCalledWith(
        {
          _id: fixture.assignmentId,
          coupon: fixture.couponId,
          user: fixture.userId,
          reservedQuantity: { $gte: 1 },
        },
        {
          $inc: {
            reservedQuantity: -1,
            remainingQuantity: 1,
          },
        },
        expect.objectContaining({
          returnDocument: "after",
          session: fixture.session,
        }),
      );
    });

    it("releases the global campaign usage reservation", async () => {
      const fixture = createFixture();

      mockSuccessfulReservation(fixture);
      mockSuccessfulAssignmentUpdate(fixture);
      mockSuccessfulCouponUpdate(fixture);

      mockSessionQuery(mocks.reservationFindOneAndUpdate, {
        ...fixture.reservation,
        status: "released",
      });

      await releaseCouponReservation({
        invoice: fixture.invoice,
        session: fixture.session,
        reason: "invoice_expired",
      });

      expect(mocks.couponFindOneAndUpdate).toHaveBeenCalledWith(
        {
          _id: fixture.couponId,
          reservedUsageCount: { $gte: 1 },
        },
        {
          $inc: {
            reservedUsageCount: -1,
          },
        },
        expect.objectContaining({
          returnDocument: "after",
          session: fixture.session,
        }),
      );
    });

    it("stores the release reason and timestamp", async () => {
      const fixture = createFixture();

      mockSuccessfulReservation(fixture);
      mockSuccessfulAssignmentUpdate(fixture);
      mockSuccessfulCouponUpdate(fixture);

      mockSessionQuery(mocks.reservationFindOneAndUpdate, {
        ...fixture.reservation,
        status: "released",
      });

      await releaseCouponReservation({
        invoice: fixture.invoice,
        session: fixture.session,
        reason: "invoice_expired",
      });

      expect(mocks.reservationFindOneAndUpdate).toHaveBeenCalledWith(
        {
          _id: fixture.reservationId,
          status: "reserved",
        },
        {
          $set: {
            status: "released",
            releasedAt: expect.any(Date),
            releaseReason: "invoice_expired",
          },
        },
        expect.objectContaining({
          returnDocument: "after",
          session: fixture.session,
        }),
      );
    });
  });
});
