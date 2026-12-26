
import mongoose from "mongoose";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  findOne: vi.fn(),
  findOneAndUpdate: vi.fn(),
  findById: vi.fn(),
  transactionFindOne: vi.fn(),
  staffFindById: vi.fn(),
  creditWallet: vi.fn(),
  hasStaffPermission: vi.fn(),
}));

vi.mock("../../models/financial/walletTopUpRequest.model.js", () => ({
  default: {
    create: mocks.create,
    findOne: mocks.findOne,
    findOneAndUpdate: mocks.findOneAndUpdate,
    findById: mocks.findById,
  },
}));

vi.mock("../../models/financial/transaction.model.js", () => ({
  default: {
    findOne: mocks.transactionFindOne,
  },
}));

vi.mock("../../models/personas/staff/staff.model.js", () => ({
  default: {
    findById: mocks.staffFindById,
  },
}));

vi.mock("./wallet.service.js", () => ({
  creditWallet: mocks.creditWallet,
}));

vi.mock("../personas/staff/staffPermission.service.js", () => ({
  hasStaffPermission: mocks.hasStaffPermission,
}));

import {
  createWalletTopUpRequest,
  cancelWalletTopUpRequest,
  approveWalletTopUpRequest,
  rejectWalletTopUpRequest,
  getWalletTopUpRequestById,
} from "./walletTopUpRequest.service.js";

const USER_ID = "65a000000000000000000001";
const OTHER_USER_ID = "65a000000000000000000002";
const STAFF_ID = "65a000000000000000000003";
const REQUEST_ID = "65a000000000000000000004";
const TRANSACTION_ID = "65a000000000000000000005";

const createSession = () => ({
  withTransaction: vi.fn(async (callback) => callback()),
  endSession: vi.fn().mockResolvedValue(undefined),
});

const createSessionQuery = (result) => ({
  select: vi.fn().mockReturnThis(),
  session: vi.fn().mockResolvedValue(result),
});

const createRequest = (overrides = {}) => ({
  _id: REQUEST_ID,
  user: USER_ID,
  amount: {
    amount: 5000,
    currency: "USD",
  },
  provider: "whish_money",
  providerReference: "WHISH-123",
  status: "pending",
  reviewedBy: null,
  reviewedAt: null,
  reviewNote: null,
  rejectionReason: null,
  transaction: null,
  save: vi.fn().mockResolvedValue(undefined),
  ...overrides,
});

const createStaff = (overrides = {}) => ({
  _id: STAFF_ID,
  user_id: OTHER_USER_ID,
  employment_status: "active",
  ...overrides,
});

const validCreateData = (overrides = {}) => ({
  userId: USER_ID,
  amount: {
    amount: 5000,
    currency: "USD",
  },
  provider: "whish_money",
  providerReference: "WHISH-123",
  idempotencyKey: "request-001",
  ...overrides,
});

describe("Wallet Top-up Request Service", () => {
  let session;

  beforeEach(() => {
    vi.clearAllMocks();

    session = createSession();

    vi.spyOn(mongoose, "startSession").mockResolvedValue(session);

    mocks.create.mockResolvedValue([createRequest()]);
    mocks.findOne.mockResolvedValue(null);
    mocks.findOneAndUpdate.mockResolvedValue(null);
    mocks.findById.mockReturnValue(createSessionQuery(null));

    mocks.transactionFindOne.mockReturnValue(
      createSessionQuery(null),
    );

    mocks.staffFindById.mockReturnValue(
      createSessionQuery(createStaff()),
    );

    mocks.hasStaffPermission.mockResolvedValue(true);

    mocks.creditWallet.mockResolvedValue({
      wallet: {
        _id: "65a000000000000000000006",
        balance: 5000,
      },
      transaction: {
        _id: TRANSACTION_ID,
      },
      replayed: false,
    });
  });

  // ---------------------------------------------------------------------------
  // createWalletTopUpRequest
  // ---------------------------------------------------------------------------

  describe("createWalletTopUpRequest", () => {
    it("creates a valid wallet top-up request", async () => {
      const request = createRequest();

      mocks.create.mockResolvedValueOnce([request]);

      const result = await createWalletTopUpRequest(
        validCreateData(),
      );

      expect(result.request).toBe(request);
      expect(result.replayed).toBe(false);

      expect(mocks.create).toHaveBeenCalledWith([
        expect.objectContaining({
          user: USER_ID,
          provider: "whish_money",
          amount: {
            amount: 5000,
            currency: "USD",
          },
          idempotencyKey: `wallet-top-up:${USER_ID}:request-001`,
        }),
      ]);
    });

    it("normalizes provider and currency", async () => {
      await createWalletTopUpRequest(
        validCreateData({
          provider: " WHISH_MONEY ",
          amount: {
            amount: 5000,
            currency: "usd",
          },
        }),
      );

      expect(mocks.create).toHaveBeenCalledWith([
        expect.objectContaining({
          provider: "whish_money",
          amount: {
            amount: 5000,
            currency: "USD",
          },
        }),
      ]);
    });

    it("rejects an invalid user ID", async () => {
      await expect(
        createWalletTopUpRequest(
          validCreateData({
            userId: "invalid",
          }),
        ),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_USER_ID",
      });

      expect(mocks.create).not.toHaveBeenCalled();
    });

    it("rejects an invalid amount", async () => {
      await expect(
        createWalletTopUpRequest(
          validCreateData({
            amount: {
              amount: -100,
              currency: "USD",
            },
          }),
        ),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_AMOUNT",
      });

      expect(mocks.create).not.toHaveBeenCalled();
    });

    it("rejects an unsupported currency", async () => {
      await expect(
        createWalletTopUpRequest(
          validCreateData({
            amount: {
              amount: 5000,
              currency: "EUR",
            },
          }),
        ),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_AMOUNT",
      });
    });

    it("rejects an invalid provider", async () => {
      await expect(
        createWalletTopUpRequest(
          validCreateData({
            provider: "Whish Money",
          }),
        ),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_PROVIDER",
      });
    });

    it("requires an idempotency key", async () => {
      await expect(
        createWalletTopUpRequest(
          validCreateData({
            idempotencyKey: "",
          }),
        ),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_IDEMPOTENCY_KEY",
      });
    });

    it("returns the existing request for an identical retry", async () => {
      const existing = createRequest();

      mocks.create.mockRejectedValueOnce({
        code: 11000,
      });

      mocks.findOne.mockResolvedValueOnce(existing);

      const result = await createWalletTopUpRequest(
        validCreateData(),
      );

      expect(result.request).toBe(existing);
      expect(result.replayed).toBe(true);
    });

    it("rejects reuse of an idempotency key with different data", async () => {
      const existing = createRequest({
        amount: {
          amount: 7000,
          currency: "USD",
        },
      });

      mocks.create.mockRejectedValueOnce({
        code: 11000,
      });

      mocks.findOne.mockResolvedValueOnce(existing);

      await expect(
        createWalletTopUpRequest(validCreateData()),
      ).rejects.toMatchObject({
        statusCode: 409,
        code: "IDEMPOTENCY_KEY_CONFLICT",
      });
    });

    it("rejects a duplicate provider transfer reference", async () => {
      mocks.create.mockRejectedValueOnce({
        code: 11000,
      });

      mocks.findOne.mockResolvedValueOnce(null);

      await expect(
        createWalletTopUpRequest(validCreateData()),
      ).rejects.toMatchObject({
        statusCode: 409,
        code: "DUPLICATE_PROVIDER_REFERENCE",
      });
    });
  });

  // ---------------------------------------------------------------------------
  // cancelWalletTopUpRequest
  // ---------------------------------------------------------------------------

  describe("cancelWalletTopUpRequest", () => {
    it("cancels the user's pending request", async () => {
      const cancelled = createRequest({
        status: "cancelled",
      });

      mocks.findOneAndUpdate.mockResolvedValueOnce(cancelled);

      const result = await cancelWalletTopUpRequest({
        requestId: REQUEST_ID,
        userId: USER_ID,
      });

      expect(result).toBe(cancelled);

      expect(mocks.findOneAndUpdate).toHaveBeenCalledWith(
        {
          _id: REQUEST_ID,
          user: USER_ID,
          status: "pending",
        },
        {
          $set: expect.objectContaining({
            status: "cancelled",
            cancelledAt: expect.any(Date),
            cancelledByUser: USER_ID,
          }),
        },
        {
          returnDocument: "after",
          runValidators: true,
        },
      );
    });

    it("does not allow another user to cancel the request", async () => {
      mocks.findOne.mockResolvedValueOnce(null);

      await expect(
        cancelWalletTopUpRequest({
          requestId: REQUEST_ID,
          userId: OTHER_USER_ID,
        }),
      ).rejects.toMatchObject({
        statusCode: 404,
        code: "WALLET_TOP_UP_NOT_FOUND",
      });
    });

    it("rejects cancellation of an already reviewed request", async () => {
      mocks.findOne.mockResolvedValueOnce(
        createRequest({
          status: "approved",
        }),
      );

      await expect(
        cancelWalletTopUpRequest({
          requestId: REQUEST_ID,
          userId: USER_ID,
        }),
      ).rejects.toMatchObject({
        statusCode: 409,
        code: "WALLET_TOP_UP_NOT_CANCELLABLE",
      });
    });
  });

  // ---------------------------------------------------------------------------
  // approveWalletTopUpRequest
  // ---------------------------------------------------------------------------

  describe("approveWalletTopUpRequest", () => {
    it("approves a pending request and credits the wallet", async () => {
      const request = createRequest();

      mocks.findById.mockReturnValueOnce(
        createSessionQuery(request),
      );

      const result = await approveWalletTopUpRequest({
        requestId: REQUEST_ID,
        staffId: STAFF_ID,
        reviewNote: "Transfer verified.",
      });

      expect(mocks.hasStaffPermission).toHaveBeenCalledWith(
        STAFF_ID,
        "financial.wallet_top_up.review",
      );

      expect(mocks.creditWallet).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: USER_ID,
          amount: request.amount,
          source: "wallet_top_up",
          referenceId: REQUEST_ID,
          idempotencyKey: `top-up:${REQUEST_ID}`,
          createdBy: OTHER_USER_ID,
          session,
        }),
      );

      expect(request.status).toBe("approved");
      expect(request.reviewedBy).toBe(STAFF_ID);
      expect(request.reviewedAt).toBeInstanceOf(Date);
      expect(request.transaction).toBe(TRANSACTION_ID);

      expect(request.save).toHaveBeenCalledWith({
        session,
      });

      expect(result.request).toBe(request);
      expect(result.replayed).toBe(false);
      expect(session.endSession).toHaveBeenCalledTimes(1);
    });

    it("rejects a reviewer without permission", async () => {
      mocks.hasStaffPermission.mockResolvedValueOnce(false);

      await expect(
        approveWalletTopUpRequest({
          requestId: REQUEST_ID,
          staffId: STAFF_ID,
        }),
      ).rejects.toMatchObject({
        statusCode: 403,
        code: "WALLET_TOP_UP_REVIEW_FORBIDDEN",
      });

      expect(mocks.creditWallet).not.toHaveBeenCalled();
      expect(mongoose.startSession).not.toHaveBeenCalled();
    });

    it("rejects an inactive reviewer", async () => {
      mocks.staffFindById.mockReturnValueOnce(
        createSessionQuery(
          createStaff({
            employment_status: "terminated",
          }),
        ),
      );

      await expect(
        approveWalletTopUpRequest({
          requestId: REQUEST_ID,
          staffId: STAFF_ID,
        }),
      ).rejects.toMatchObject({
        statusCode: 403,
        code: "STAFF_NOT_ACTIVE",
      });

      expect(mocks.creditWallet).not.toHaveBeenCalled();
    });

    it("prevents staff from approving their own request", async () => {
      const request = createRequest({
        user: OTHER_USER_ID,
      });

      mocks.findById.mockReturnValueOnce(
        createSessionQuery(request),
      );

      await expect(
        approveWalletTopUpRequest({
          requestId: REQUEST_ID,
          staffId: STAFF_ID,
        }),
      ).rejects.toMatchObject({
        statusCode: 403,
        code: "SELF_APPROVAL_FORBIDDEN",
      });

      expect(mocks.creditWallet).not.toHaveBeenCalled();
    });

    it("rejects approval of a non-pending request", async () => {
      const request = createRequest({
        status: "rejected",
      });

      mocks.findById.mockReturnValueOnce(
        createSessionQuery(request),
      );

      await expect(
        approveWalletTopUpRequest({
          requestId: REQUEST_ID,
          staffId: STAFF_ID,
        }),
      ).rejects.toMatchObject({
        statusCode: 409,
        code: "WALLET_TOP_UP_NOT_PENDING",
      });

      expect(mocks.creditWallet).not.toHaveBeenCalled();
    });

    it("does not credit the wallet again for an approved request", async () => {
      const request = createRequest({
        status: "approved",
        transaction: TRANSACTION_ID,
      });

      mocks.findById.mockReturnValueOnce(
        createSessionQuery(request),
      );

      const transaction = {
        _id: TRANSACTION_ID,
        source: "wallet_top_up",
        referenceId: REQUEST_ID,
      };

      mocks.transactionFindOne.mockReturnValueOnce(
        createSessionQuery(transaction),
      );

      const result = await approveWalletTopUpRequest({
        requestId: REQUEST_ID,
        staffId: STAFF_ID,
      });

      expect(result.replayed).toBe(true);
      expect(result.transaction).toBe(transaction);
      expect(mocks.creditWallet).not.toHaveBeenCalled();
    });

    it("detects an inconsistent approved request without a ledger entry", async () => {
      const request = createRequest({
        status: "approved",
        transaction: TRANSACTION_ID,
      });

      mocks.findById.mockReturnValueOnce(
        createSessionQuery(request),
      );

      mocks.transactionFindOne.mockReturnValueOnce(
        createSessionQuery(null),
      );

      await expect(
        approveWalletTopUpRequest({
          requestId: REQUEST_ID,
          staffId: STAFF_ID,
        }),
      ).rejects.toMatchObject({
        statusCode: 500,
        code: "WALLET_TOP_UP_LEDGER_INCONSISTENT",
      });

      expect(mocks.creditWallet).not.toHaveBeenCalled();
    });
  });

  // ---------------------------------------------------------------------------
  // rejectWalletTopUpRequest
  // ---------------------------------------------------------------------------

  describe("rejectWalletTopUpRequest", () => {
    it("rejects a pending request with a reason", async () => {
      const request = createRequest();

      mocks.findById.mockReturnValueOnce(
        createSessionQuery(request),
      );

      const result = await rejectWalletTopUpRequest({
        requestId: REQUEST_ID,
        staffId: STAFF_ID,
        rejectionReason: "Transfer could not be verified.",
        reviewNote: "Reference mismatch.",
      });

      expect(request.status).toBe("rejected");
      expect(request.reviewedBy).toBe(STAFF_ID);
      expect(request.reviewedAt).toBeInstanceOf(Date);
      expect(request.rejectionReason).toBe(
        "Transfer could not be verified.",
      );

      expect(request.save).toHaveBeenCalledWith({
        session,
      });

      expect(result).toBe(request);
      expect(mocks.creditWallet).not.toHaveBeenCalled();
    });

    it("requires a rejection reason", async () => {
      await expect(
        rejectWalletTopUpRequest({
          requestId: REQUEST_ID,
          staffId: STAFF_ID,
          rejectionReason: "   ",
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_REJECTION_REASON",
      });

      expect(mongoose.startSession).not.toHaveBeenCalled();
    });

    it("rejects review by an unauthorized staff member", async () => {
      mocks.hasStaffPermission.mockResolvedValueOnce(false);

      await expect(
        rejectWalletTopUpRequest({
          requestId: REQUEST_ID,
          staffId: STAFF_ID,
          rejectionReason: "Invalid transfer.",
        }),
      ).rejects.toMatchObject({
        statusCode: 403,
        code: "WALLET_TOP_UP_REVIEW_FORBIDDEN",
      });
    });

    it("does not allow staff to reject their own request", async () => {
      const request = createRequest({
        user: OTHER_USER_ID,
      });

      mocks.findById.mockReturnValueOnce(
        createSessionQuery(request),
      );

      await expect(
        rejectWalletTopUpRequest({
          requestId: REQUEST_ID,
          staffId: STAFF_ID,
          rejectionReason: "Invalid transfer.",
        }),
      ).rejects.toMatchObject({
        statusCode: 403,
        code: "SELF_REVIEW_FORBIDDEN",
      });
    });

    it("rejects an already processed request", async () => {
      const request = createRequest({
        status: "approved",
      });

      mocks.findById.mockReturnValueOnce(
        createSessionQuery(request),
      );

      await expect(
        rejectWalletTopUpRequest({
          requestId: REQUEST_ID,
          staffId: STAFF_ID,
          rejectionReason: "Invalid transfer.",
        }),
      ).rejects.toMatchObject({
        statusCode: 409,
        code: "WALLET_TOP_UP_NOT_PENDING",
      });
    });
  });

  // ---------------------------------------------------------------------------
  // getWalletTopUpRequestById
  // ---------------------------------------------------------------------------

  describe("getWalletTopUpRequestById", () => {
    it("returns a request belonging to the specified user", async () => {
      const request = createRequest();

      mocks.findOne.mockResolvedValueOnce(request);

      const result = await getWalletTopUpRequestById({
        requestId: REQUEST_ID,
        userId: USER_ID,
      });

      expect(result).toBe(request);

      expect(mocks.findOne).toHaveBeenCalledWith({
        _id: REQUEST_ID,
        user: USER_ID,
      });
    });

    it("rejects when the request does not exist for the user", async () => {
      mocks.findOne.mockResolvedValueOnce(null);

      await expect(
        getWalletTopUpRequestById({
          requestId: REQUEST_ID,
          userId: USER_ID,
        }),
      ).rejects.toMatchObject({
        statusCode: 404,
        code: "WALLET_TOP_UP_NOT_FOUND",
      });
    });
  });
});
