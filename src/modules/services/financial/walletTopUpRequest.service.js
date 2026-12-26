import mongoose from "mongoose";

import WalletTopUpRequest from "../../models/financial/walletTopUpRequest.model.js";
import StaffProfile from "../../models/personas/staff/staff.model.js";
import Transaction from "../../models/financial/transaction.model.js";

import {
  WALLET_TOP_UP_STATUSES,
  TRANSACTION_SOURCES,
} from "../../models/financial/financial.constants.js";

import { creditWallet } from "./wallet.service.js";

import { hasStaffPermission } from "../personas/staff/staffPermission.service.js";

import { AppError } from "../../../middlewares/errorHandling/appError.js";

const REVIEW_PERMISSION = "financial.wallet_top_up.review";

const fail = (status, message, code, details) => {
  throw new AppError(status, message, code, details);
};

const ensureId = (value, field) => {
  if (!mongoose.isObjectIdOrHexString(value)) {
    fail(
      400,
      `A valid ${field} is required.`,
      `INVALID_${field.toUpperCase()}`,
    );
  }

  return value;
};

const ensureAmount = (amount) => {
  if (
    !amount ||
    typeof amount !== "object" ||
    !Number.isSafeInteger(amount.amount) ||
    amount.amount <= 0 ||
    typeof amount.currency !== "string" ||
    !["USD", "LBP"].includes(amount.currency.trim().toUpperCase())
  ) {
    fail(
      400,
      "A valid positive monetary amount is required.",
      "INVALID_AMOUNT",
    );
  }

  return {
    amount: amount.amount,
    currency: amount.currency.trim().toUpperCase(),
  };
};

const ensureText = (value, field, maxLength, required = false) => {
  if (value === undefined || value === null) {
    if (required) {
      fail(400, `${field} is required.`, `INVALID_${field.toUpperCase()}`);
    }

    return null;
  }

  if (typeof value !== "string") {
    fail(400, `${field} must be a string.`, `INVALID_${field.toUpperCase()}`);
  }

  const normalized = value.trim();

  if ((required && !normalized) || normalized.length > maxLength) {
    fail(400, `Invalid ${field}.`, `INVALID_${field.toUpperCase()}`);
  }

  return normalized || null;
};

const ensureProvider = (provider) => {
  const normalized = ensureText(provider, "provider", 80, true).toLowerCase();

  if (!/^[a-z][a-z0-9_-]*$/.test(normalized)) {
    fail(400, "Invalid payment provider identifier.", "INVALID_PROVIDER");
  }

  return normalized;
};

const ensureIdempotencyKey = (value, userId) => {
  const key = ensureText(value, "idempotency_key", 100, true);

  return `wallet-top-up:${userId}:${key}`;
};

const ensureSession = async (operation) => {
  const session = await mongoose.startSession();

  try {
    let result;

    await session.withTransaction(async () => {
      result = await operation(session);
    });

    return result;
  } finally {
    await session.endSession();
  }
};

const ensureActiveReviewer = async (staffId, session) => {
  const staff = await StaffProfile.findById(staffId)
    .select("_id user_id employment_status")
    .session(session);

  if (!staff) {
    fail(404, "Staff member not found.", "STAFF_NOT_FOUND");
  }

  if (staff.employment_status !== "active") {
    fail(
      403,
      "Inactive staff members cannot review top-up requests.",
      "STAFF_NOT_ACTIVE",
    );
  }

  return staff;
};

const ensureReviewPermission = async (staffId) => {
  const allowed = await hasStaffPermission(staffId, REVIEW_PERMISSION);

  if (!allowed) {
    fail(
      403,
      "You are not authorized to review wallet top-up requests.",
      "WALLET_TOP_UP_REVIEW_FORBIDDEN",
    );
  }
};

const ensurePendingRequest = (request) => {
  if (request.status !== WALLET_TOP_UP_STATUSES.PENDING) {
    fail(
      409,
      "Only pending wallet top-up requests can be reviewed.",
      "WALLET_TOP_UP_NOT_PENDING",
    );
  }
};

/**
 * Create a wallet top-up request.
 */
export const createWalletTopUpRequest = async (data = {}) => {
  const userId = ensureId(data.userId, "user_id");
  const amount = ensureAmount(data.amount);
  const provider = ensureProvider(data.provider);

  const providerReference = ensureText(
    data.providerReference,
    "provider_reference",
    200,
  );

  const senderName = ensureText(data.senderName, "sender_name", 150);
  const senderPhone = ensureText(data.senderPhone, "sender_phone", 30);
  const userNote = ensureText(data.userNote, "user_note", 1000);

  const idempotencyKey = ensureIdempotencyKey(data.idempotencyKey, userId);

  try {
    const [request] = await WalletTopUpRequest.create([
      {
        user: userId,
        amount,
        provider,
        providerReference,
        senderName,
        senderPhone,
        userNote,
        idempotencyKey,
      },
    ]);

    return {
      request,
      replayed: false,
    };
  } catch (error) {
    if (error?.code !== 11000) {
      throw error;
    }

    const existing = await WalletTopUpRequest.findOne({
      idempotencyKey,
    });

    if (existing) {
      const matches =
        String(existing.user) === String(userId) &&
        existing.amount.amount === amount.amount &&
        existing.amount.currency === amount.currency &&
        existing.provider === provider &&
        (existing.providerReference ?? null) === providerReference &&
        (existing.senderName ?? null) === senderName &&
        (existing.senderPhone ?? null) === senderPhone &&
        (existing.userNote ?? null) === userNote;

      if (!matches) {
        fail(
          409,
          "The idempotency key has already been used for a different request.",
          "IDEMPOTENCY_KEY_CONFLICT",
        );
      }

      return {
        request: existing,
        replayed: true,
      };
    }

    fail(
      409,
      "This provider transfer reference has already been submitted.",
      "DUPLICATE_PROVIDER_REFERENCE",
    );
  }
};

/**
 * Cancel the user's own pending top-up request.
 */
export const cancelWalletTopUpRequest = async ({ requestId, userId } = {}) => {
  const id = ensureId(requestId, "request_id");
  const user = ensureId(userId, "user_id");

  const request = await WalletTopUpRequest.findOneAndUpdate(
    {
      _id: id,
      user,
      status: WALLET_TOP_UP_STATUSES.PENDING,
    },
    {
      $set: {
        status: WALLET_TOP_UP_STATUSES.CANCELLED,
        cancelledAt: new Date(),
        cancelledByUser: user,
      },
    },
    {
      returnDocument: "after",
      runValidators: true,
    },
  );

  if (request) {
    return request;
  }

  const existing = await WalletTopUpRequest.findOne({
    _id: id,
    user,
  });

  if (!existing) {
    fail(404, "Wallet top-up request not found.", "WALLET_TOP_UP_NOT_FOUND");
  }

  fail(
    409,
    "Only pending wallet top-up requests can be cancelled.",
    "WALLET_TOP_UP_NOT_CANCELLABLE",
  );
};

/**
 * Approve a top-up request and credit the wallet atomically.
 */
export const approveWalletTopUpRequest = async ({
  requestId,
  staffId,
  reviewNote = null,
} = {}) => {
  const id = ensureId(requestId, "request_id");
  const reviewerId = ensureId(staffId, "staff_id");

  const normalizedReviewNote = ensureText(reviewNote, "review_note", 1000);

  await ensureReviewPermission(reviewerId);

  return ensureSession(async (session) => {
    const staff = await ensureActiveReviewer(reviewerId, session);

    const request = await WalletTopUpRequest.findById(id).session(session);

    if (!request) {
      fail(404, "Wallet top-up request not found.", "WALLET_TOP_UP_NOT_FOUND");
    }

    // Safe replay: an approved request must never credit the wallet twice.
    if (request.status === WALLET_TOP_UP_STATUSES.APPROVED) {
      const transaction = await Transaction.findOne({
        _id: request.transaction,
        source: TRANSACTION_SOURCES.WALLET_TOP_UP,
        referenceId: request._id,
      }).session(session);

      if (!transaction) {
        fail(
          500,
          "Approved top-up request has no matching wallet transaction.",
          "WALLET_TOP_UP_LEDGER_INCONSISTENT",
        );
      }

      return {
        request,
        transaction,
        replayed: true,
      };
    }

    ensurePendingRequest(request);

    if (String(request.user) === String(staff.user_id)) {
      fail(
        403,
        "Staff members cannot approve their own wallet top-up requests.",
        "SELF_APPROVAL_FORBIDDEN",
      );
    }

    const creditResult = await creditWallet({
      userId: request.user,
      amount: request.amount,
      source: TRANSACTION_SOURCES.WALLET_TOP_UP,
      referenceId: request._id,
      idempotencyKey: `top-up:${request._id}`,
      description: `Wallet top-up via ${request.provider}`,
      createdBy: staff.user_id,
      session,
    });

    request.status = WALLET_TOP_UP_STATUSES.APPROVED;
    request.reviewedBy = staff._id;
    request.reviewedAt = new Date();
    request.reviewNote = normalizedReviewNote;
    request.rejectionReason = null;
    request.transaction = creditResult.transaction._id;

    await request.save({ session });

    return {
      request,
      wallet: creditResult.wallet,
      transaction: creditResult.transaction,
      replayed: creditResult.replayed,
    };
  });
};

/**
 * Reject a pending top-up request.
 */
export const rejectWalletTopUpRequest = async ({
  requestId,
  staffId,
  rejectionReason,
  reviewNote = null,
} = {}) => {
  const id = ensureId(requestId, "request_id");
  const reviewerId = ensureId(staffId, "staff_id");

  const reason = ensureText(rejectionReason, "rejection_reason", 1000, true);

  const normalizedReviewNote = ensureText(reviewNote, "review_note", 1000);

  await ensureReviewPermission(reviewerId);

  return ensureSession(async (session) => {
    const staff = await ensureActiveReviewer(reviewerId, session);

    const request = await WalletTopUpRequest.findById(id).session(session);

    if (!request) {
      fail(404, "Wallet top-up request not found.", "WALLET_TOP_UP_NOT_FOUND");
    }

    ensurePendingRequest(request);

    if (String(request.user) === String(staff.user_id)) {
      fail(
        403,
        "Staff members cannot reject their own wallet top-up requests.",
        "SELF_REVIEW_FORBIDDEN",
      );
    }

    request.status = WALLET_TOP_UP_STATUSES.REJECTED;
    request.reviewedBy = staff._id;
    request.reviewedAt = new Date();
    request.reviewNote = normalizedReviewNote;
    request.rejectionReason = reason;

    await request.save({ session });

    return request;
  });
};

/**
 * Retrieve a top-up request belonging to a specific user.
 */
export const getWalletTopUpRequestById = async ({ requestId, userId } = {}) => {
  const id = ensureId(requestId, "request_id");
  const user = ensureId(userId, "user_id");

  const request = await WalletTopUpRequest.findOne({
    _id: id,
    user,
  });

  if (!request) {
    fail(404, "Wallet top-up request not found.", "WALLET_TOP_UP_NOT_FOUND");
  }

  return request;
};
