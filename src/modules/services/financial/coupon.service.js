import Coupon from "../../models/financial/coupon.model.js";
import CouponAssignment, {
  COUPON_ASSIGNMENT_STATUSES,
} from "../../models/financial/couponAssignment.model.js";
import CouponRedemption from "../../models/financial/couponRedemption.model.js";
import CouponReservation, {
  COUPON_RESERVATION_STATUSES,
} from "../../models/financial/couponReservation.model.js";

import { PAYMENT_STATUSES } from "../../models/financial/financial.constants.js";

import { AppError } from "../../../middlewares/errorHandling/appError.js";

// -----------------------------------------------------------------------------
// Shared helpers
// -----------------------------------------------------------------------------

function fail(status, message, code, details) {
  throw new AppError(status, message, code, details);
}

function ensureObject(value, name) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    fail(400, `${name} must be an object.`, "INVALID_ARGUMENT");
  }
}

function ensureActiveSession(session) {
  if (!session || typeof session.inTransaction !== "function") {
    fail(
      500,
      "An active MongoDB transaction is required.",
      "TRANSACTION_REQUIRED",
    );
  }

  if (!session.inTransaction()) {
    fail(
      500,
      "The supplied MongoDB session is not inside an active transaction.",
      "TRANSACTION_NOT_ACTIVE",
    );
  }
}

function getId(value) {
  if (value == null) return null;

  return String(value._id ?? value);
}

function assertSameId(actual, expected, message, code) {
  if (getId(actual) !== getId(expected)) {
    fail(409, message, code);
  }
}

function assertInvoiceHasCoupon(invoice) {
  if (!invoice.coupon) {
    fail(
      400,
      "The invoice does not contain a coupon.",
      "INVOICE_HAS_NO_COUPON",
    );
  }

  if (!invoice.user) {
    fail(400, "The invoice does not contain a user.", "INVOICE_USER_REQUIRED");
  }
}

function getInvoiceDiscount(invoice) {
  const discount = invoice.discount;

  if (
    !discount ||
    !Number.isSafeInteger(discount.amount) ||
    discount.amount <= 0 ||
    typeof discount.currency !== "string"
  ) {
    fail(
      409,
      "The invoice does not contain a valid coupon discount.",
      "INVALID_INVOICE_COUPON_DISCOUNT",
    );
  }

  if (discount.currency !== invoice.currency) {
    fail(
      409,
      "The coupon discount currency does not match the invoice currency.",
      "COUPON_DISCOUNT_CURRENCY_MISMATCH",
    );
  }

  return discount;
}

function assertReservationMatchesInvoice(reservation, invoice) {
  assertSameId(
    reservation.invoice,
    invoice._id,
    "The coupon reservation belongs to another invoice.",
    "COUPON_RESERVATION_INVOICE_MISMATCH",
  );

  assertSameId(
    reservation.coupon,
    invoice.coupon,
    "The coupon reservation belongs to another coupon.",
    "COUPON_RESERVATION_COUPON_MISMATCH",
  );

  assertSameId(
    reservation.user,
    invoice.user,
    "The coupon reservation belongs to another user.",
    "COUPON_RESERVATION_USER_MISMATCH",
  );
}

function assertRedemptionMatchesInvoice(redemption, invoice, reservation) {
  assertSameId(
    redemption.invoice,
    invoice._id,
    "The coupon redemption belongs to another invoice.",
    "COUPON_REDEMPTION_INVOICE_MISMATCH",
  );

  assertSameId(
    redemption.coupon,
    invoice.coupon,
    "The coupon redemption belongs to another coupon.",
    "COUPON_REDEMPTION_COUPON_MISMATCH",
  );

  assertSameId(
    redemption.user,
    invoice.user,
    "The coupon redemption belongs to another user.",
    "COUPON_REDEMPTION_USER_MISMATCH",
  );

  assertSameId(
    redemption.couponReservation,
    reservation._id,
    "The coupon redemption references another reservation.",
    "COUPON_REDEMPTION_RESERVATION_MISMATCH",
  );
}

// -----------------------------------------------------------------------------
// Reserve coupon for invoice
// -----------------------------------------------------------------------------

/**
 * Reserves exactly one use from the oldest eligible assignment.
 *
 * The assignment and campaign reservation are performed atomically
 * within the supplied MongoDB transaction.
 */
export async function reserveCouponForInvoice({ invoice, session }) {
  ensureObject(invoice, "Invoice");
  ensureActiveSession(session);

  if (!invoice.coupon) {
    return null;
  }

  assertInvoiceHasCoupon(invoice);

  if (!invoice._id) {
    fail(
      400,
      "The invoice must be saved before reserving a coupon.",
      "INVOICE_ID_REQUIRED",
    );
  }

  const existingReservation = await CouponReservation.findOne({
    invoice: invoice._id,
  }).session(session);

  if (existingReservation) {
    assertReservationMatchesInvoice(existingReservation, invoice);

    if (existingReservation.status === COUPON_RESERVATION_STATUSES.RESERVED) {
      return existingReservation;
    }

    if (existingReservation.status === COUPON_RESERVATION_STATUSES.REDEEMED) {
      fail(
        409,
        "The coupon has already been redeemed for this invoice.",
        "COUPON_ALREADY_REDEEMED",
      );
    }

    fail(
      409,
      "A released coupon reservation cannot be reserved again.",
      "COUPON_RESERVATION_ALREADY_RELEASED",
    );
  }

  const now = new Date();

  // The coupon must exist. Its commercial eligibility was validated
  // during invoice creation; the reservation secures that right.
  const coupon = await Coupon.findById(invoice.coupon).session(session);

  if (!coupon) {
    fail(404, "Coupon not found.", "COUPON_NOT_FOUND");
  }

  // FIFO: oldest assignment first, then _id as deterministic tie-breaker.
  const assignment = await CouponAssignment.findOne({
    coupon: invoice.coupon,
    user: invoice.user,
    status: COUPON_ASSIGNMENT_STATUSES.ACTIVE,
    validFrom: { $lte: now },
    $or: [{ validUntil: null }, { validUntil: { $gt: now } }],
    remainingQuantity: { $gte: 1 },
  })
    .sort({ assignedAt: 1, _id: 1 })
    .session(session);

  if (!assignment) {
    fail(
      409,
      "The user has no available assignment for this coupon.",
      "COUPON_ASSIGNMENT_NOT_AVAILABLE",
    );
  }

  // Atomically reserve one use from the selected assignment.
  const updatedAssignment = await CouponAssignment.findOneAndUpdate(
    {
      _id: assignment._id,
      coupon: invoice.coupon,
      user: invoice.user,
      status: COUPON_ASSIGNMENT_STATUSES.ACTIVE,
      validFrom: { $lte: now },
      $or: [{ validUntil: null }, { validUntil: { $gt: now } }],
      remainingQuantity: { $gte: 1 },
    },
    {
      $inc: {
        remainingQuantity: -1,
        reservedQuantity: 1,
      },
    },
    {
      returnDocument: "after",
      session,
    },
  );

  if (!updatedAssignment) {
    fail(
      409,
      "The coupon assignment no longer has an available use.",
      "COUPON_ASSIGNMENT_QUANTITY_UNAVAILABLE",
    );
  }

  // Reserve one global campaign slot.
  // The $expr condition prevents concurrent invoices from exceeding
  // usageLimit, including currently reserved uses.
  const campaignFilter = {
    _id: coupon._id,
  };

  if (coupon.usageLimit != null) {
    campaignFilter.$expr = {
      $lt: [
        {
          $add: ["$usageCount", "$reservedUsageCount"],
        },
        "$usageLimit",
      ],
    };
  }

  const updatedCoupon = await Coupon.findOneAndUpdate(
    campaignFilter,
    {
      $inc: {
        reservedUsageCount: 1,
      },
    },
    {
      returnDocument: "after",
      session,
    },
  );

  if (!updatedCoupon) {
    fail(
      409,
      "The coupon campaign has reached its usage limit.",
      "COUPON_USAGE_LIMIT_REACHED",
    );
  }

  const [reservation] = await CouponReservation.create(
    [
      {
        coupon: coupon._id,
        couponAssignment: updatedAssignment._id,
        user: invoice.user,
        invoice: invoice._id,
        status: COUPON_RESERVATION_STATUSES.RESERVED,
        reservedAt: now,
      },
    ],
    { session },
  );

  return reservation;
}

// -----------------------------------------------------------------------------
// Redeem coupon after successful payment
// -----------------------------------------------------------------------------

/**
 * Converts an existing reservation into a redeemed use.
 *
 * This operation must run in the same transaction as payment settlement
 * and invoice payment recording.
 */
export async function redeemCouponForInvoice({ invoice, payment, session }) {
  ensureObject(invoice, "Invoice");
  ensureObject(payment, "Payment");
  ensureActiveSession(session);

  if (payment.status !== PAYMENT_STATUSES.SUCCEEDED) {
    fail(
      409,
      "A coupon can only be redeemed after a successful payment.",
      "PAYMENT_NOT_SUCCEEDED",
    );
  }

  assertSameId(
    payment.invoice,
    invoice._id,
    "The payment does not belong to this invoice.",
    "PAYMENT_INVOICE_MISMATCH",
  );

  assertSameId(
    payment.user,
    invoice.user,
    "The payment does not belong to this invoice user.",
    "PAYMENT_USER_MISMATCH",
  );

  if (!invoice.coupon) {
    return null;
  }

  assertInvoiceHasCoupon(invoice);

  if (!invoice.couponSnapshot?.code) {
    fail(
      409,
      "The invoice does not contain a coupon snapshot.",
      "COUPON_SNAPSHOT_REQUIRED",
    );
  }

  const discount = getInvoiceDiscount(invoice);

  const reservation = await CouponReservation.findOne({
    invoice: invoice._id,
  }).session(session);

  if (!reservation) {
    fail(
      409,
      "No coupon reservation exists for this invoice.",
      "COUPON_RESERVATION_NOT_FOUND",
    );
  }

  assertReservationMatchesInvoice(reservation, invoice);

  // Idempotency: a later partial payment must not redeem the coupon again.
  const existingRedemption = await CouponRedemption.findOne({
    invoice: invoice._id,
  }).session(session);

  if (existingRedemption) {
    assertRedemptionMatchesInvoice(existingRedemption, invoice, reservation);

    return existingRedemption;
  }

  if (reservation.status === COUPON_RESERVATION_STATUSES.RELEASED) {
    fail(
      409,
      "The coupon reservation has already been released.",
      "COUPON_RESERVATION_ALREADY_RELEASED",
    );
  }

  if (reservation.status !== COUPON_RESERVATION_STATUSES.RESERVED) {
    fail(
      409,
      "The coupon reservation cannot be redeemed in its current state.",
      "INVALID_COUPON_RESERVATION_STATUS",
    );
  }

  const coupon = await Coupon.findById(invoice.coupon).session(session);

  if (!coupon) {
    fail(404, "Coupon not found.", "COUPON_NOT_FOUND");
  }

  if (coupon.code !== invoice.couponSnapshot.code) {
    fail(
      409,
      "The coupon code does not match the invoice snapshot.",
      "COUPON_CODE_MISMATCH",
    );
  }

  if (coupon.currency !== discount.currency) {
    fail(
      409,
      "The coupon currency does not match the invoice discount.",
      "COUPON_CURRENCY_MISMATCH",
    );
  }

  const now = new Date();

  // Consume the reserved assignment use.
  // Do not require the assignment to remain active or unexpired:
  // the reservation secured the right when the invoice was created.
  const updatedAssignment = await CouponAssignment.findOneAndUpdate(
    {
      _id: reservation.couponAssignment,
      coupon: reservation.coupon,
      user: reservation.user,
      reservedQuantity: { $gte: 1 },
    },
    {
      $inc: {
        reservedQuantity: -1,
      },
    },
    {
      returnDocument: "after",
      session,
    },
  );

  if (!updatedAssignment) {
    fail(
      409,
      "The reserved assignment quantity is inconsistent.",
      "COUPON_ASSIGNMENT_RESERVATION_INCONSISTENT",
    );
  }

  // Convert the campaign reservation into a successful redemption.
  const updatedCoupon = await Coupon.findOneAndUpdate(
    {
      _id: reservation.coupon,
      reservedUsageCount: { $gte: 1 },
    },
    {
      $inc: {
        reservedUsageCount: -1,
        usageCount: 1,
      },
    },
    {
      returnDocument: "after",
      session,
    },
  );

  if (!updatedCoupon) {
    fail(
      409,
      "The reserved campaign usage is inconsistent.",
      "COUPON_CAMPAIGN_RESERVATION_INCONSISTENT",
    );
  }

  const updatedReservation = await CouponReservation.findOneAndUpdate(
    {
      _id: reservation._id,
      status: COUPON_RESERVATION_STATUSES.RESERVED,
    },
    {
      $set: {
        status: COUPON_RESERVATION_STATUSES.REDEEMED,
        redeemedAt: now,
      },
    },
    {
      returnDocument: "after",
      session,
    },
  );

  if (!updatedReservation) {
    fail(
      409,
      "The coupon reservation could not be redeemed.",
      "COUPON_RESERVATION_REDEMPTION_FAILED",
    );
  }

  const [redemption] = await CouponRedemption.create(
    [
      {
        coupon: reservation.coupon,
        couponAssignment: reservation.couponAssignment,
        couponReservation: reservation._id,
        user: reservation.user,
        invoice: invoice._id,
        payment: payment._id,
        couponCode: invoice.couponSnapshot.code,
        discount,
        redeemedAt: now,
      },
    ],
    { session },
  );

  return redemption;
}

// -----------------------------------------------------------------------------
// Release coupon reservation
// -----------------------------------------------------------------------------

/**
 * Releases a reserved coupon use when an unpaid invoice is voided or expires.
 *
 * The caller must verify the invoice lifecycle and unpaid status
 * before calling this function.
 */
export async function releaseCouponReservation({ invoice, session, reason }) {
  ensureObject(invoice, "Invoice");
  ensureActiveSession(session);

  if (!invoice.coupon) {
    return null;
  }

  assertInvoiceHasCoupon(invoice);

  if (!invoice._id) {
    fail(
      400,
      "The invoice must have an ID before releasing its coupon.",
      "INVOICE_ID_REQUIRED",
    );
  }

  if (
    typeof reason !== "string" ||
    !reason.trim() ||
    reason.trim().length > 200
  ) {
    fail(
      400,
      "A valid coupon reservation release reason is required.",
      "INVALID_COUPON_RELEASE_REASON",
    );
  }

  const reservation = await CouponReservation.findOne({
    invoice: invoice._id,
  }).session(session);

  if (!reservation) {
    fail(
      409,
      "No coupon reservation exists for this invoice.",
      "COUPON_RESERVATION_NOT_FOUND",
    );
  }

  assertReservationMatchesInvoice(reservation, invoice);

  // Idempotency: releasing an already released reservation is harmless.
  if (reservation.status === COUPON_RESERVATION_STATUSES.RELEASED) {
    return reservation;
  }

  if (reservation.status === COUPON_RESERVATION_STATUSES.REDEEMED) {
    fail(
      409,
      "A redeemed coupon reservation cannot be released.",
      "COUPON_RESERVATION_ALREADY_REDEEMED",
    );
  }

  if (reservation.status !== COUPON_RESERVATION_STATUSES.RESERVED) {
    fail(
      409,
      "The coupon reservation cannot be released in its current state.",
      "INVALID_COUPON_RESERVATION_STATUS",
    );
  }

  const now = new Date();

  // Restore the reserved use to the assignment's available quantity.
  // Assignment status and validity are intentionally not checked here.
  const updatedAssignment = await CouponAssignment.findOneAndUpdate(
    {
      _id: reservation.couponAssignment,
      coupon: reservation.coupon,
      user: reservation.user,
      reservedQuantity: { $gte: 1 },
    },
    {
      $inc: {
        reservedQuantity: -1,
        remainingQuantity: 1,
      },
    },
    {
      returnDocument: "after",
      session,
    },
  );

  if (!updatedAssignment) {
    fail(
      409,
      "The reserved assignment quantity is inconsistent.",
      "COUPON_ASSIGNMENT_RESERVATION_INCONSISTENT",
    );
  }

  // Release the global campaign slot.
  const updatedCoupon = await Coupon.findOneAndUpdate(
    {
      _id: reservation.coupon,
      reservedUsageCount: { $gte: 1 },
    },
    {
      $inc: {
        reservedUsageCount: -1,
      },
    },
    {
      returnDocument: "after",
      session,
    },
  );

  if (!updatedCoupon) {
    fail(
      409,
      "The reserved campaign usage is inconsistent.",
      "COUPON_CAMPAIGN_RESERVATION_INCONSISTENT",
    );
  }

  const releasedReservation = await CouponReservation.findOneAndUpdate(
    {
      _id: reservation._id,
      status: COUPON_RESERVATION_STATUSES.RESERVED,
    },
    {
      $set: {
        status: COUPON_RESERVATION_STATUSES.RELEASED,
        releasedAt: now,
        releaseReason: reason.trim(),
      },
    },
    {
      returnDocument: "after",
      session,
    },
  );

  if (!releasedReservation) {
    fail(
      409,
      "The coupon reservation could not be released.",
      "COUPON_RESERVATION_RELEASE_FAILED",
    );
  }

  return releasedReservation;
}
