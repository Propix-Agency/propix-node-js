import { beforeEach, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";

const {
  RefundMock,
  paymentFindById,
  paymentFindOne,
  paymentFind,
  walletFindOne,
  walletFindById,
  transactionFindOne,
  creditWalletMock,
  permissionCheck,
  invoiceFindById,
  subscriptionFind,
} = vi.hoisted(() => {
  const Refund = vi.fn();
  Refund.findById = vi.fn();
  Refund.findOne = vi.fn();
  Refund.find = vi.fn();
  Refund.countDocuments = vi.fn();

  const Payment = {
    findById: vi.fn(),
    findOne: vi.fn(),
    find: vi.fn(),
  };

  const Wallet = {
    findOne: vi.fn(),
    findById: vi.fn(),
  };

  const Transaction = {
    findOne: vi.fn(),
  };

  const Invoice = {
    findById: vi.fn(),
  };

  const Subscription = {
    find: vi.fn(),
  };

  return {
    RefundMock: Refund,
    paymentFindById: Payment.findById,
    paymentFindOne: Payment.findOne,
    walletFindOne: Wallet.findOne,
    walletFindById: Wallet.findById,
    transactionFindOne: Transaction.findOne,
    creditWalletMock: vi.fn(),
    permissionCheck: vi.fn(),
    invoiceFindById: Invoice.findById,
    paymentFind: Payment.find,
    subscriptionFind: Subscription.find,
  };
});

vi.mock("./wallet.service.js", () => ({
  creditWallet: creditWalletMock,
}));

vi.mock("../../models/financial/refund.model.js", () => ({
  default: RefundMock,
}));

vi.mock("../../models/financial/payment.model.js", () => ({
  default: {
    findById: paymentFindById,
    findOne: paymentFindOne,
    find: paymentFind,
  },
}));

vi.mock("../../models/financial/wallet.model.js", () => ({
  default: {
    findOne: walletFindOne,
    findById: walletFindById,
  },
}));

vi.mock("../../models/financial/transaction.model.js", () => ({
  default: {
    findOne: transactionFindOne,
  },
}));

vi.mock("../personas/staff/staffPermission.service.js", () => ({
  hasStaffPermission: permissionCheck,
}));

vi.mock("../../models/financial/invoice.model.js", () => ({
  default: {
    findById: invoiceFindById,
  },
}));

vi.mock("../../models/subscription/subscription.model.js", () => ({
  default: {
    find: subscriptionFind,
  },
}));

import {
  REFUND_PERMISSIONS,
  approveRefund,
  cancelRefundRequest,
  createRefundRequest,
  executeApprovedRefund,
  initiateAdministrativeRefund,
  rejectRefund,
  retryFailedRefundExecution,
} from "./refund.service.js";

const USER_ID = "650000000000000000000001";
const STAFF_ID = "650000000000000000000002";
const PAYMENT_ID = "650000000000000000000003";
const REFUND_ID = "650000000000000000000004";

const createPayment = (overrides = {}) => ({
  _id: PAYMENT_ID,
  user: USER_ID,
  amount: { amount: 10000, currency: "USD" },
  status: "succeeded",
  refund: null,
  save: vi.fn(async function () {
    return this;
  }),
  ...overrides,
});

const createRefund = (overrides = {}) => ({
  _id: REFUND_ID,
  user: USER_ID,
  requestedByUser: USER_ID,
  initiationType: "user_request",
  requestedAmount: { amount: 5000, currency: "USD" },
  approvedAmount: null,
  payment: PAYMENT_ID,
  status: "pending",
  decision: null,
  decisionHistory: [],
  auditHistory: [],
  execution: { status: "not_started", attempts: 0 },
  save: vi.fn(async function () {
    return this;
  }),
  ...overrides,
});

const createExecution = (overrides = {}) => {
  const data = {
    status: "pending",
    attempts: 0,
    ...overrides,
  };

  return {
    ...data,
    toObject: () => ({ ...data }),
  };
};

const sessionQuery = (value) => ({
  session: vi.fn().mockResolvedValue(value),
});

const expectDomainError = async (promise, statusCode, code) => {
  await expect(promise).rejects.toMatchObject({ statusCode, code });
};

beforeEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();

  vi.spyOn(mongoose, "startSession").mockResolvedValue({
    withTransaction: async (callback) => callback(),
    endSession: vi.fn().mockResolvedValue(undefined),
  });

  permissionCheck.mockResolvedValue(true);

  RefundMock.mockImplementation(function (data) {
    Object.assign(this, data);
    this._id = REFUND_ID;
    this.auditHistory ??= [];
    this.requestHistory ??= [];
    this.decisionHistory ??= [];
    this.execution ??= { status: "not_started", attempts: 0 };
    this.decision ??= null;
    this.approvedAmount ??= null;
    this.save = vi.fn(async () => this);
  });

  invoiceFindById.mockReturnValue(
    sessionQuery({
      _id: "650000000000000000000007",
      total: { amount: 10000, currency: "USD" },
      status: "paid",
      save: vi.fn(async function () {
        return this;
      }),
    }),
  );

  // Default: no refunded payments for the invoice.
  // Individual tests override this when needed.
  paymentFind.mockReturnValue(sessionQuery([]));

  subscriptionFind.mockReturnValue(sessionQuery([]));
});

describe("Refund Service", () => {
  describe("createRefundRequest", () => {
    it("creates a refund request for the payment owner", async () => {
      const payment = createPayment();
      paymentFindById.mockResolvedValue(payment);
      RefundMock.findOne.mockResolvedValue(null);

      const refund = await createRefundRequest({
        userId: USER_ID,
        paymentId: PAYMENT_ID,
        requestedAmount: { amount: 4000, currency: "USD" },
        reasonCode: "service_not_delivered",
        reason: "The purchased service was not delivered.",
      });

      expect(refund.status).toBe("pending");
      expect(refund.requestedByUser).toBe(USER_ID);
      expect(refund.save).toHaveBeenCalledOnce();
      expect(payment.save).toHaveBeenCalledOnce();
      expect(payment.refund).toBe(refund._id);
    });

    it("saves the refund and payment link in the same MongoDB transaction", async () => {
      const session = {
        withTransaction: vi.fn(async (callback) => callback()),
        endSession: vi.fn().mockResolvedValue(undefined),
      };

      mongoose.startSession.mockResolvedValue(session);

      const payment = createPayment();
      paymentFindById.mockResolvedValue(payment);
      RefundMock.findOne.mockResolvedValue(null);

      const result = await createRefundRequest({
        userId: USER_ID,
        paymentId: PAYMENT_ID,
        requestedAmount: { amount: 4000, currency: "USD" },
        reasonCode: "billing_error",
        reason: "The charged amount was incorrect.",
      });

      expect(result.save).toHaveBeenCalledWith({ session });
      expect(payment.save).toHaveBeenCalledWith({ session });
      expect(session.endSession).toHaveBeenCalledOnce();
    });

    it("allows a rejected request to be resubmitted with a different reason", async () => {
      const payment = createPayment({ refund: REFUND_ID });

      const rejectedRefund = createRefund({
        status: "rejected",
        decision: {
          decision: "rejected",
          reason: "Not enough details.",
        },
        reasonCode: "billing_error",
        reason: "The original charge was incorrect.",
        requestHistory: [
          {
            requestedAmount: { amount: 5000, currency: "USD" },
            reasonCode: "billing_error",
            reason: "The original charge was incorrect.",
            submittedByUser: USER_ID,
          },
        ],
        decisionHistory: [
          {
            decision: "rejected",
            decidedByStaff: STAFF_ID,
            reason: "Not enough details.",
          },
        ],
        execution: { status: "not_started", attempts: 2 },
      });

      paymentFindById.mockResolvedValue(payment);
      RefundMock.findOne.mockResolvedValue(rejectedRefund);

      const result = await createRefundRequest({
        userId: USER_ID,
        paymentId: PAYMENT_ID,
        requestedAmount: { amount: 3000, currency: "USD" },
        reasonCode: "service_not_delivered",
        reason: "The purchased service was not delivered.",
      });

      expect(result).toBe(rejectedRefund);
      expect(result.status).toBe("pending");
      expect(result.requestHistory).toHaveLength(2);
      expect(result.requestHistory[1].reasonCode).toBe("service_not_delivered");
      expect(result.decisionHistory).toHaveLength(1);
      expect(result.execution.attempts).toBe(2);
      expect(result.save).toHaveBeenCalledOnce();
    });

    it("rejects a request for another user's payment", async () => {
      paymentFindById.mockResolvedValue(
        createPayment({
          user: "650000000000000000000099",
        }),
      );

      await expectDomainError(
        createRefundRequest({
          userId: USER_ID,
          paymentId: PAYMENT_ID,
          requestedAmount: { amount: 1000, currency: "USD" },
          reasonCode: "billing_error",
          reason: "Incorrect charge.",
        }),
        403,
        "PAYMENT_OWNER_MISMATCH",
      );
    });

    it("rejects a request exceeding the original payment", async () => {
      paymentFindById.mockResolvedValue(createPayment());

      await expectDomainError(
        createRefundRequest({
          userId: USER_ID,
          paymentId: PAYMENT_ID,
          requestedAmount: { amount: 10001, currency: "USD" },
          reasonCode: "billing_error",
          reason: "Incorrect charge.",
        }),
        400,
        "INVALID_REFUND_AMOUNT",
      );
    });
  });

  describe("administrative initiation", () => {
    it("creates a pending administrative refund without approving it", async () => {
      const payment = createPayment();
      paymentFindById.mockResolvedValue(payment);

      const result = await initiateAdministrativeRefund({
        staffId: STAFF_ID,
        paymentId: PAYMENT_ID,
        requestedAmount: { amount: 2500, currency: "USD" },
        reasonCode: "billing_correction",
        reason: "Administrative correction after a billing issue.",
      });

      expect(permissionCheck).toHaveBeenCalledWith(
        STAFF_ID,
        REFUND_PERMISSIONS.INITIATE,
      );
      expect(result.initiationType).toBe("admin_initiated");
      expect(result.status).toBe("pending");
      expect(result.decision).toBeNull();
      expect(payment.refund).toBe(result._id);
      expect(result.save).toHaveBeenCalledOnce();
      expect(payment.save).toHaveBeenCalledOnce();
    });
  });

  describe("staff decisions", () => {
    it("allows approval for a lower partial amount", async () => {
      const refund = createRefund();
      RefundMock.findById.mockResolvedValue(refund);

      const result = await approveRefund({
        staffId: STAFF_ID,
        refundId: REFUND_ID,
        approvedAmount: { amount: 2500, currency: "USD" },
        reason: "Approved partially after review.",
      });

      expect(permissionCheck).toHaveBeenCalledWith(
        STAFF_ID,
        REFUND_PERMISSIONS.APPROVE,
      );
      expect(result.approvedAmount).toEqual({
        amount: 2500,
        currency: "USD",
      });
      expect(result.status).toBe("approved");
      expect(result.execution.status).toBe("pending");
      expect(result.save).toHaveBeenCalledOnce();
    });

    it("does not allow approval above the requested amount", async () => {
      RefundMock.findById.mockResolvedValue(createRefund());

      await expectDomainError(
        approveRefund({
          staffId: STAFF_ID,
          refundId: REFUND_ID,
          approvedAmount: { amount: 5001, currency: "USD" },
          reason: "Approved.",
        }),
        400,
        "INVALID_APPROVED_AMOUNT",
      );
    });

    it("rejects approval when the staff member lacks permission", async () => {
      permissionCheck.mockResolvedValue(false);

      await expectDomainError(
        approveRefund({
          staffId: STAFF_ID,
          refundId: REFUND_ID,
          approvedAmount: { amount: 1000, currency: "USD" },
          reason: "Approved.",
        }),
        403,
        "REFUND_PERMISSION_DENIED",
      );

      expect(RefundMock.findById).not.toHaveBeenCalled();
    });

    it("records a rejection without starting execution", async () => {
      const refund = createRefund();
      RefundMock.findById.mockResolvedValue(refund);

      const result = await rejectRefund({
        staffId: STAFF_ID,
        refundId: REFUND_ID,
        reason: "Insufficient evidence.",
      });

      expect(result.status).toBe("rejected");
      expect(result.decision.decision).toBe("rejected");
      expect(result.execution.status).toBe("not_started");
      expect(result.save).toHaveBeenCalledOnce();
    });
  });

  describe("cancellation", () => {
    it("allows the requester to cancel a pending request", async () => {
      const refund = createRefund();
      RefundMock.findById.mockResolvedValue(refund);

      const result = await cancelRefundRequest({
        userId: USER_ID,
        refundId: REFUND_ID,
      });

      expect(result.status).toBe("cancelled");
      expect(result.cancelledByUser).toBe(USER_ID);
      expect(result.cancelledAt).toBeInstanceOf(Date);
    });

    it("does not allow cancellation after approval", async () => {
      RefundMock.findById.mockResolvedValue(
        createRefund({
          status: "approved",
          decision: { decision: "approved" },
        }),
      );

      await expectDomainError(
        cancelRefundRequest({
          userId: USER_ID,
          refundId: REFUND_ID,
        }),
        409,
        "REFUND_NOT_CANCELLABLE",
      );
    });
  });

  describe("refund execution", () => {
    it("credits the wallet and completes the approved refund", async () => {
      const session = {
        withTransaction: vi.fn(async (callback) => callback()),
        endSession: vi.fn().mockResolvedValue(undefined),
      };

      mongoose.startSession.mockResolvedValue(session);

      const refund = createRefund({
        payment: PAYMENT_ID,
        status: "approved",
        approvedAmount: { amount: 4000, currency: "USD" },
        execution: createExecution(),
      });

      const payment = createPayment({
        refund: REFUND_ID,
      });

      const wallet = {
        _id: "650000000000000000000005",
      };

      const transaction = {
        _id: "650000000000000000000006",
      };

      RefundMock.findById.mockReturnValue(sessionQuery(refund));
      paymentFindById.mockReturnValue(sessionQuery(payment));
      transactionFindOne.mockReturnValue(sessionQuery(null));

      creditWalletMock.mockResolvedValue({
        wallet,
        transaction,
        replayed: false,
      });

      const result = await executeApprovedRefund({
        refundId: REFUND_ID,
      });

      expect(creditWalletMock).toHaveBeenCalledWith({
        userId: USER_ID,
        amount: {
          amount: 4000,
          currency: "USD",
        },
        source: "refund",
        referenceId: REFUND_ID,
        idempotencyKey: `refund:${REFUND_ID}:wallet-credit`,
        description: `Refund for payment ${PAYMENT_ID}`,
        session,
      });

      expect(payment.status).toBe("partially_refunded");
      expect(payment.refundedAmount).toEqual({
        amount: 4000,
        currency: "USD",
      });

      expect(refund.status).toBe("completed");
      expect(refund.execution.status).toBe("completed");
      expect(refund.execution.wallet).toBe(wallet._id);
      expect(refund.execution.transaction).toBe(transaction._id);
      expect(refund.execution.idempotencyKey).toBe(
        `wallet:credit:refund:${REFUND_ID}:wallet-credit`,
      );

      expect(payment.save).toHaveBeenCalledWith({ session });
      expect(refund.save).toHaveBeenCalledWith({ session });
      expect(result).toBe(refund);
      expect(session.endSession).toHaveBeenCalledOnce();
    });

    it("marks the invoice and its subscriptions as refunded when the full invoice amount is refunded", async () => {
      const session = {
        withTransaction: vi.fn(async (callback) => callback()),
        endSession: vi.fn().mockResolvedValue(undefined),
      };

      mongoose.startSession.mockResolvedValue(session);

      const invoice = {
        _id: "650000000000000000000007",
        total: { amount: 10000, currency: "USD" },
        status: "paid",
        save: vi.fn(async function () {
          return this;
        }),
      };

      const refund = createRefund({
        payment: PAYMENT_ID,
        status: "approved",
        approvedAmount: { amount: 10000, currency: "USD" },
        reason: "Full refund approved.",
        execution: createExecution(),
      });

      const payment = createPayment({
        refund: REFUND_ID,
        invoice: invoice._id,
      });

      const subscription = {
        status: "active",
        refund: null,
        save: vi.fn(async function () {
          return this;
        }),
      };

      const previousRefundDate = new Date("2026-01-15T10:00:00.000Z");

      const alreadyRefundedSubscription = {
        status: "refunded",
        refund: {
          refund_id: "650000000000000000000099",
          refunded_at: previousRefundDate,
          reason: "Previously refunded.",
        },
        save: vi.fn(),
      };

      const wallet = {
        _id: "650000000000000000000005",
      };

      const transaction = {
        _id: "650000000000000000000006",
      };

      RefundMock.findById.mockReturnValue(sessionQuery(refund));
      paymentFindById.mockReturnValue(sessionQuery(payment));
      invoiceFindById.mockReturnValue(sessionQuery(invoice));

      // The invoice has been fully refunded in USD.
      // This must be configured inside this test because invoice is local here.
      paymentFind.mockReturnValue(
        sessionQuery([
          {
            invoice: invoice._id,
            refundedAmount: {
              amount: 10000,
              currency: "USD",
            },
          },
        ]),
      );

      subscriptionFind.mockReturnValue(
        sessionQuery([subscription, alreadyRefundedSubscription]),
      );

      transactionFindOne.mockReturnValue(sessionQuery(null));

      creditWalletMock.mockResolvedValue({
        wallet,
        transaction,
        replayed: false,
      });

      const result = await executeApprovedRefund({
        refundId: REFUND_ID,
      });

      expect(invoice.status).toBe("refunded");
      expect(invoice.save).toHaveBeenCalledWith({ session });

      expect(subscription.status).toBe("refunded");
      expect(subscription.refund).toMatchObject({
        refund_id: REFUND_ID,
        reason: "Full refund approved.",
      });
      expect(subscription.refund.refunded_at).toBeInstanceOf(Date);
      expect(subscription.save).toHaveBeenCalledWith({ session });

      expect(subscriptionFind).toHaveBeenCalledWith({
        invoice_id: invoice._id,
      });

      expect(payment.status).toBe("refunded");
      expect(payment.save).toHaveBeenCalledWith({ session });

      expect(alreadyRefundedSubscription.status).toBe("refunded");

      expect(alreadyRefundedSubscription.refund).toEqual({
        refund_id: "650000000000000000000099",
        refunded_at: previousRefundDate,
        reason: "Previously refunded.",
      });

      expect(alreadyRefundedSubscription.save).not.toHaveBeenCalled();

      expect(refund.status).toBe("completed");
      expect(result).toBe(refund);
      expect(session.endSession).toHaveBeenCalledOnce();
    });

    it("rejects a full invoice refund when a payment refund uses a different currency", async () => {
      const session = {
        withTransaction: vi.fn(async (callback) => callback()),
        endSession: vi.fn().mockResolvedValue(undefined),
      };

      mongoose.startSession.mockResolvedValue(session);

      const invoice = {
        _id: "650000000000000000000007",
        total: { amount: 10000, currency: "USD" },
        status: "paid",
        save: vi.fn(),
      };

      const refund = createRefund({
        payment: PAYMENT_ID,
        status: "approved",
        approvedAmount: { amount: 10000, currency: "USD" },
        execution: createExecution(),
      });

      const payment = createPayment({
        refund: REFUND_ID,
        invoice: invoice._id,
      });

      RefundMock.findById.mockReturnValue(sessionQuery(refund));
      paymentFindById.mockReturnValue(sessionQuery(payment));
      invoiceFindById.mockReturnValue(sessionQuery(invoice));

      paymentFind.mockReturnValue(
        sessionQuery([
          {
            invoice: invoice._id,
            refundedAmount: {
              amount: 10000,
              currency: "LBP",
            },
          },
        ]),
      );

      transactionFindOne.mockReturnValue(sessionQuery(null));

      creditWalletMock.mockResolvedValue({
        wallet: { _id: "650000000000000000000005" },
        transaction: { _id: "650000000000000000000006" },
        replayed: false,
      });

      await expect(
        executeApprovedRefund({ refundId: REFUND_ID }),
      ).rejects.toMatchObject({
        code: "REFUND_CURRENCY_MISMATCH",
      });

      expect(invoice.status).toBe("paid");
      expect(invoice.save).not.toHaveBeenCalled();
      expect(session.endSession).toHaveBeenCalledOnce();
    });

    it("reconciles an existing legacy refund transaction without crediting again", async () => {
      const session = {
        withTransaction: vi.fn(async (callback) => callback()),
        endSession: vi.fn().mockResolvedValue(undefined),
      };

      mongoose.startSession.mockResolvedValue(session);

      const refund = createRefund({
        payment: PAYMENT_ID,
        status: "approved",
        approvedAmount: { amount: 4000, currency: "USD" },
        execution: createExecution(),
      });

      const payment = createPayment({
        refund: REFUND_ID,
      });

      const wallet = {
        _id: "650000000000000000000005",
        user: USER_ID,
        currency: "USD",
      };

      const existingTransaction = {
        _id: "650000000000000000000006",
        wallet: wallet._id,
        source: "refund",
        type: "credit",
        referenceId: REFUND_ID,
        amount: { amount: 4000, currency: "USD" },
        createdAt: new Date("2026-01-01T10:00:00.000Z"),
      };

      RefundMock.findById.mockReturnValue(sessionQuery(refund));
      transactionFindOne.mockReturnValue(sessionQuery(existingTransaction));
      walletFindById.mockReturnValue(sessionQuery(wallet));
      paymentFindById.mockReturnValue(sessionQuery(payment));

      const result = await executeApprovedRefund({
        refundId: REFUND_ID,
      });

      expect(transactionFindOne).toHaveBeenCalledWith({
        idempotencyKey: {
          $in: [
            `wallet:credit:refund:${REFUND_ID}:wallet-credit`,
            `refund:${REFUND_ID}:wallet-credit`,
          ],
        },
      });

      expect(creditWalletMock).not.toHaveBeenCalled();
      expect(refund.status).toBe("completed");
      expect(refund.execution.transaction).toBe(existingTransaction._id);
      expect(result).toBe(refund);
    });

    it("records a failed execution while preserving the refund approval", async () => {
      const session = {
        withTransaction: vi.fn(async (callback) => callback()),
        endSession: vi.fn().mockResolvedValue(undefined),
      };

      mongoose.startSession.mockResolvedValue(session);

      const refund = createRefund({
        payment: PAYMENT_ID,
        status: "approved",
        approvedAmount: { amount: 4000, currency: "USD" },
        execution: createExecution(),
      });

      const payment = createPayment({
        refund: REFUND_ID,
      });

      RefundMock.findById
        .mockReturnValueOnce(sessionQuery(refund))
        .mockResolvedValueOnce(refund);

      paymentFindById.mockReturnValue(sessionQuery(payment));
      transactionFindOne.mockReturnValue(sessionQuery(null));

      creditWalletMock.mockRejectedValue(
        Object.assign(new Error("Wallet is frozen."), {
          code: "REFUND_WALLET_NOT_ACTIVE",
        }),
      );

      await expect(
        executeApprovedRefund({ refundId: REFUND_ID }),
      ).rejects.toMatchObject({
        code: "REFUND_WALLET_NOT_ACTIVE",
      });

      expect(refund.status).toBe("approved");
      expect(refund.execution.status).toBe("failed");
      expect(refund.execution.lastErrorCode).toBe("REFUND_WALLET_NOT_ACTIVE");

      expect(refund.save).toHaveBeenCalled();
      expect(session.endSession).toHaveBeenCalledOnce();
    });
  });
});
