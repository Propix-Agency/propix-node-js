import mongoose from "mongoose";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  SUBSCRIPTION_SOURCES,
  SUBSCRIPTION_STATUSES,
} from "../../models/subscription/subscription.constants.js";

const mocks = vi.hoisted(() => ({
  paymentFindOne: vi.fn(),
  paymentCreate: vi.fn(),
  invoiceFindOne: vi.fn(),
  transactionFindOne: vi.fn(),
  debitWallet: vi.fn(),
  recordInvoicePayment: vi.fn(),
  redeemCouponForInvoice: vi.fn(),
  subscriptionCreate: vi.fn(),
  subscriptionFind: vi.fn(),
}));

vi.mock("../../models/financial/payment.model.js", () => ({
  default: {
    findOne: mocks.paymentFindOne,
    create: mocks.paymentCreate,
  },
}));

vi.mock("../../models/financial/invoice.model.js", () => ({
  default: {
    findOne: mocks.invoiceFindOne,
  },
}));

vi.mock("../../models/financial/transaction.model.js", () => ({
  default: {
    findOne: mocks.transactionFindOne,
  },
}));

vi.mock("../../models/subscription/subscription.model.js", () => ({
  default: {
    find: mocks.subscriptionFind,
    create: mocks.subscriptionCreate,
  },
}));

vi.mock("./wallet.service.js", () => ({
  debitWallet: mocks.debitWallet,
}));

vi.mock("./invoice.service.js", () => ({
  recordInvoicePayment: mocks.recordInvoicePayment,
}));

vi.mock("./coupon.service.js", () => ({
  redeemCouponForInvoice: mocks.redeemCouponForInvoice,
}));

import { payInvoiceWithWallet } from "./payment.service.js";

import {
  INVOICE_STATUSES,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  PRICING_TARGETS,
  TRANSACTION_SOURCES,
} from "../../models/financial/financial.constants.js";

const { Types } = mongoose;

const createId = () => new Types.ObjectId();

const createQuery = (value) => ({
  session: vi.fn().mockResolvedValue(value),
});

describe("Payment Service", () => {
  let session;
  let invoice;
  let payment;
  let transaction;
  let updatedInvoice;

  let invoiceId;
  let userId;

  const validInput = () => ({
    invoiceId,
    userId,
    amount: {
      amount: 5000,
      currency: "USD",
    },
    idempotencyKey: "payment-request-001",
  });

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.resetAllMocks();

    invoiceId = createId();
    userId = createId();

    invoice = {
      _id: invoiceId,
      user: userId,
      invoiceNumber: "INV-2026-0001",
      currency: "USD",
      status: INVOICE_STATUSES.OPEN,
      amountDue: {
        amount: 10000,
        currency: "USD",
      },
    };

    payment = {
      _id: createId(),
      invoice: invoiceId,
      user: userId,
      amount: {
        amount: 5000,
        currency: "USD",
      },
      method: PAYMENT_METHODS.WALLET,
      status: PAYMENT_STATUSES.SUCCEEDED,
      paidAt: new Date(),
    };

    transaction = {
      _id: createId(),
      user: userId,
      referenceId: payment._id,
      source: TRANSACTION_SOURCES.PAYMENT,
      type: "debit",
      status: "completed",
      idempotencyKey: `wallet:debit:payment:${payment._id}`,
      amount: {
        amount: 5000,
        currency: "USD",
      },
    };

    updatedInvoice = {
      ...invoice,
      status: INVOICE_STATUSES.PARTIALLY_PAID,
      amountDue: {
        amount: 5000,
        currency: "USD",
      },
    };

    session = {
      withTransaction: vi.fn(async (callback) => callback(session)),
      inTransaction: vi.fn(() => true),
      endSession: vi.fn().mockResolvedValue(undefined),
    };

    vi.spyOn(mongoose, "startSession").mockResolvedValue(session);

    mocks.paymentFindOne.mockReturnValue(createQuery(null));

    mocks.invoiceFindOne.mockReturnValue(createQuery(invoice));

    mocks.transactionFindOne.mockReturnValue(createQuery(null));

    mocks.paymentCreate.mockResolvedValue([payment]);

    mocks.debitWallet.mockResolvedValue({
      transaction,
    });

    mocks.recordInvoicePayment.mockResolvedValue(updatedInvoice);

    mocks.redeemCouponForInvoice.mockResolvedValue(null);
    mocks.subscriptionFind.mockReturnValue(createQuery([]));

    mocks.subscriptionCreate.mockResolvedValue([]);
  });

  describe("Input Validation", () => {
    it("should reject a missing input object", async () => {
      await expect(payInvoiceWithWallet(null)).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_INPUT",
      });

      expect(mongoose.startSession).not.toHaveBeenCalled();
    });

    it("should reject unsupported input fields", async () => {
      await expect(
        payInvoiceWithWallet({
          ...validInput(),
          status: "succeeded",
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "UNSUPPORTED_FIELDS",
      });
    });

    it("should reject an invalid invoice ID", async () => {
      await expect(
        payInvoiceWithWallet({
          ...validInput(),
          invoiceId: "invalid-id",
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_INVOICE_ID",
      });
    });

    it("should reject an invalid user ID", async () => {
      await expect(
        payInvoiceWithWallet({
          ...validInput(),
          userId: "invalid-id",
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_USER_ID",
      });
    });

    it("should reject zero or negative amounts", async () => {
      await expect(
        payInvoiceWithWallet({
          ...validInput(),
          amount: {
            amount: 0,
            currency: "USD",
          },
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_AMOUNT",
      });
    });

    it("should reject unsupported currencies", async () => {
      await expect(
        payInvoiceWithWallet({
          ...validInput(),
          amount: {
            amount: 5000,
            currency: "EUR",
          },
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_CURRENCY",
      });
    });

    it("should reject a missing idempotency key", async () => {
      const input = validInput();
      delete input.idempotencyKey;

      await expect(payInvoiceWithWallet(input)).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_IDEMPOTENCY_KEY",
      });
    });
  });

  describe("Successful Payments", () => {
    it("should pay an invoice using the wallet", async () => {
      const result = await payInvoiceWithWallet(validInput());

      expect(result).toEqual({
        payment,
        transaction,
        invoice: updatedInvoice,
        replayed: false,
      });

      expect(mocks.paymentCreate).toHaveBeenCalledOnce();

      expect(mocks.paymentCreate).toHaveBeenCalledWith(
        [
          expect.objectContaining({
            invoice: invoiceId,
            user: userId,
            amount: {
              amount: 5000,
              currency: "USD",
            },
            method: PAYMENT_METHODS.WALLET,
            status: PAYMENT_STATUSES.SUCCEEDED,
            idempotencyKey: `wallet-payment:${userId}:payment-request-001`,
            paidAt: expect.any(Date),
          }),
        ],
        { session },
      );

      expect(mocks.debitWallet).toHaveBeenCalledWith(
        expect.objectContaining({
          userId,
          amount: {
            amount: 5000,
            currency: "USD",
          },
          source: TRANSACTION_SOURCES.PAYMENT,
          referenceId: payment._id,
          idempotencyKey: `payment:${payment._id}`,
          session,
        }),
      );

      expect(mocks.recordInvoicePayment).toHaveBeenCalledWith({
        invoiceId,
        amount: {
          amount: 5000,
          currency: "USD",
        },
        session,
      });

      expect(mocks.redeemCouponForInvoice).toHaveBeenCalledOnce();

      expect(mocks.redeemCouponForInvoice).toHaveBeenCalledWith({
        invoice,
        payment,
        session,
      });

      expect(session.withTransaction).toHaveBeenCalledOnce();
      expect(session.endSession).toHaveBeenCalledOnce();
    });

    it("should support partial invoice payments", async () => {
      const input = validInput();

      input.amount.amount = 3000;

      const result = await payInvoiceWithWallet(input);

      expect(result.replayed).toBe(false);

      expect(mocks.recordInvoicePayment).toHaveBeenCalledWith({
        invoiceId,
        amount: {
          amount: 3000,
          currency: "USD",
        },
        session,
      });

      expect(mocks.subscriptionFind).not.toHaveBeenCalled();
      expect(mocks.subscriptionCreate).not.toHaveBeenCalled();

      expect(mocks.redeemCouponForInvoice).toHaveBeenCalledWith({
        invoice,
        payment,
        session,
      });
    });

    it("should create multiple subscriptions after fully paying an invoice", async () => {
      const firstPlanId = createId();
      const secondPlanId = createId();

      const firstCategoryId = createId();
      const secondCategoryId = createId();

      const firstPricingId = createId();
      const secondPricingId = createId();

      const createSnapshot = ({
        planId,
        categoryId,
        pricingId,
        slug,
        pricingCode,
        amount,
      }) => ({
        plan_snapshot: {
          plan_id: planId,
          category_id: categoryId,
          name: {
            en: slug,
            ar: slug,
          },
          description: null,
          slug,
          is_admin_only: false,
          pricing_snapshot: {
            pricing_id: pricingId,
            code: pricingCode,
            name: pricingCode,
            target: PRICING_TARGETS.SUBSCRIPTION_PLAN,
            type: "fixed",
            amount,
            currency: "USD",
            interval: "monthly",
            duration_days: 30,
            free_trial_days: 0,
          },
        },
        entitlements_snapshot: [],
      });

      const firstSnapshot = createSnapshot({
        planId: firstPlanId,
        categoryId: firstCategoryId,
        pricingId: firstPricingId,
        slug: "premium-plan",
        pricingCode: "premium_monthly",
        amount: 2000,
      });

      const secondSnapshot = createSnapshot({
        planId: secondPlanId,
        categoryId: secondCategoryId,
        pricingId: secondPricingId,
        slug: "business-plan",
        pricingCode: "business_monthly",
        amount: 3000,
      });

      invoice.amountDue = {
        amount: 5000,
        currency: "USD",
      };

      invoice.items = [
        {
          target: PRICING_TARGETS.SUBSCRIPTION_PLAN,
          referenceId: firstPlanId,
          quantity: 1,
          subscriptionSnapshot: firstSnapshot,
        },
        {
          target: PRICING_TARGETS.SUBSCRIPTION_PLAN,
          referenceId: secondPlanId,
          quantity: 1,
          subscriptionSnapshot: secondSnapshot,
        },
      ];

      updatedInvoice = {
        ...invoice,
        status: INVOICE_STATUSES.PAID,
        amountPaid: {
          amount: 5000,
          currency: "USD",
        },
        amountDue: {
          amount: 0,
          currency: "USD",
        },
      };

      mocks.recordInvoicePayment.mockResolvedValue(updatedInvoice);

      mocks.subscriptionCreate.mockResolvedValue([
        { _id: createId() },
        { _id: createId() },
      ]);

      const input = validInput();

      input.amount.amount = 5000;

      const result = await payInvoiceWithWallet(input);

      expect(result.invoice.status).toBe(INVOICE_STATUSES.PAID);

      expect(mocks.subscriptionCreate).toHaveBeenCalledOnce();

      const [subscriptions, options] = mocks.subscriptionCreate.mock.calls[0];

      expect(options).toEqual({ session });

      expect(subscriptions).toHaveLength(2);

      expect(subscriptions).toEqual([
        expect.objectContaining({
          user_id: userId,
          plan_id: firstPlanId,
          invoice_id: invoiceId,
          source: SUBSCRIPTION_SOURCES.PURCHASE,
          status: SUBSCRIPTION_STATUSES.ACTIVE,
          starts_at: expect.any(Date),
          expires_at: expect.any(Date),
          activated_at: expect.any(Date),
          plan_snapshot: {
            ...firstSnapshot.plan_snapshot,
            pricing: firstSnapshot.plan_snapshot.pricing_snapshot,
            pricing_snapshot: undefined,
          },
          entitlements_snapshot: [],
          grant: null,
        }),
        expect.objectContaining({
          user_id: userId,
          plan_id: secondPlanId,
          invoice_id: invoiceId,
          source: SUBSCRIPTION_SOURCES.PURCHASE,
          status: SUBSCRIPTION_STATUSES.ACTIVE,
          starts_at: expect.any(Date),
          expires_at: expect.any(Date),
          activated_at: expect.any(Date),
          plan_snapshot: {
            ...secondSnapshot.plan_snapshot,
            pricing: secondSnapshot.plan_snapshot.pricing_snapshot,
            pricing_snapshot: undefined,
          },
          entitlements_snapshot: [],
          grant: null,
        }),
      ]);
    });

    it("should schedule a new subscription after the active subscription in the same category", async () => {
      const planId = createId();
      const categoryId = createId();
      const pricingId = createId();

      const activationTime = new Date("2026-12-22T08:00:00.000Z");
      const currentExpiration = new Date("2027-01-10T08:00:00.000Z");

      const subscriptionSnapshot = {
        plan_snapshot: {
          plan_id: planId,
          category_id: categoryId,
          name: {
            en: "premium-plan",
            ar: "premium-plan",
          },
          description: null,
          slug: "premium-plan",
          is_admin_only: false,
          pricing_snapshot: {
            pricing_id: pricingId,
            code: "premium_monthly",
            name: "premium_monthly",
            target: PRICING_TARGETS.SUBSCRIPTION_PLAN,
            type: "fixed",
            amount: 5000,
            currency: "USD",
            interval: "monthly",
            duration_days: 30,
            free_trial_days: 0,
          },
        },
        entitlements_snapshot: [],
      };

      invoice.paidAt = activationTime;

      invoice.amountDue = {
        amount: 5000,
        currency: "USD",
      };

      invoice.items = [
        {
          target: PRICING_TARGETS.SUBSCRIPTION_PLAN,
          referenceId: planId,
          quantity: 1,
          subscriptionSnapshot,
        },
      ];

      updatedInvoice = {
        ...invoice,
        status: INVOICE_STATUSES.PAID,
        amountPaid: {
          amount: 5000,
          currency: "USD",
        },
        amountDue: {
          amount: 0,
          currency: "USD",
        },
      };

      mocks.recordInvoicePayment.mockResolvedValue(updatedInvoice);

      mocks.subscriptionFind.mockReturnValue(
        createQuery([
          {
            _id: createId(),
            user_id: userId,
            plan_id: createId(),
            status: SUBSCRIPTION_STATUSES.ACTIVE,
            starts_at: new Date("2026-12-10T08:00:00.000Z"),
            expires_at: currentExpiration,
            plan_snapshot: {
              category_id: categoryId,
            },
          },
        ]),
      );

      mocks.subscriptionCreate.mockResolvedValue([{ _id: createId() }]);

      const input = validInput();
      input.amount.amount = 5000;

      const result = await payInvoiceWithWallet(input);

      expect(result.invoice.status).toBe(INVOICE_STATUSES.PAID);

      expect(mocks.subscriptionFind).toHaveBeenCalledOnce();

      expect(mocks.subscriptionCreate).toHaveBeenCalledOnce();

      const [subscriptions, options] = mocks.subscriptionCreate.mock.calls[0];

      expect(options).toEqual({ session });
      expect(subscriptions).toHaveLength(1);

      expect(subscriptions[0]).toEqual(
        expect.objectContaining({
          user_id: userId,
          plan_id: planId,
          invoice_id: invoiceId,
          source: SUBSCRIPTION_SOURCES.PURCHASE,
          status: SUBSCRIPTION_STATUSES.SCHEDULED,
          starts_at: currentExpiration,
          expires_at: new Date("2027-02-09T08:00:00.000Z"),
          activated_at: null,
        }),
      );
    });

    it("should schedule multiple subscriptions from the same category sequentially", async () => {
      const categoryId = createId();

      const firstPlanId = createId();
      const secondPlanId = createId();

      const createSnapshot = (planId, pricingId, slug) => ({
        plan_snapshot: {
          plan_id: planId,
          category_id: categoryId,
          name: {
            en: slug,
            ar: slug,
          },
          description: null,
          slug,
          is_admin_only: false,
          pricing_snapshot: {
            pricing_id: pricingId,
            code: `${slug}_monthly`,
            name: `${slug}_monthly`,
            target: PRICING_TARGETS.SUBSCRIPTION_PLAN,
            type: "fixed",
            amount: 2000,
            currency: "USD",
            interval: "monthly",
            duration_days: 30,
            free_trial_days: 0,
          },
        },
        entitlements_snapshot: [],
      });

      const firstSnapshot = createSnapshot(
        firstPlanId,
        createId(),
        "first-plan",
      );

      const secondSnapshot = createSnapshot(
        secondPlanId,
        createId(),
        "second-plan",
      );

      invoice.items = [
        {
          target: PRICING_TARGETS.SUBSCRIPTION_PLAN,
          referenceId: firstPlanId,
          quantity: 1,
          subscriptionSnapshot: firstSnapshot,
        },
        {
          target: PRICING_TARGETS.SUBSCRIPTION_PLAN,
          referenceId: secondPlanId,
          quantity: 1,
          subscriptionSnapshot: secondSnapshot,
        },
      ];

      invoice.amountDue = {
        amount: 4000,
        currency: "USD",
      };

      const activationTime = new Date("2026-12-22T08:00:00.000Z");

      invoice.paidAt = activationTime;

      updatedInvoice = {
        ...invoice,
        status: INVOICE_STATUSES.PAID,
        amountPaid: {
          amount: 4000,
          currency: "USD",
        },
        amountDue: {
          amount: 0,
          currency: "USD",
        },
      };

      mocks.recordInvoicePayment.mockResolvedValue(updatedInvoice);

      const input = validInput();
      input.amount.amount = 4000;

      await payInvoiceWithWallet(input);

      expect(mocks.subscriptionCreate).toHaveBeenCalledOnce();

      const [subscriptions, options] = mocks.subscriptionCreate.mock.calls[0];

      expect(options).toEqual({ session });
      expect(subscriptions).toHaveLength(2);

      expect(subscriptions[0]).toEqual(
        expect.objectContaining({
          plan_id: firstPlanId,
          status: SUBSCRIPTION_STATUSES.ACTIVE,
          starts_at: activationTime,
          expires_at: new Date("2027-01-21T08:00:00.000Z"),
        }),
      );

      expect(subscriptions[1]).toEqual(
        expect.objectContaining({
          plan_id: secondPlanId,
          status: SUBSCRIPTION_STATUSES.SCHEDULED,
          starts_at: new Date("2027-01-21T08:00:00.000Z"),
          expires_at: new Date("2027-02-20T08:00:00.000Z"),
          activated_at: null,
        }),
      );
    });

    it("should reject commercial purchases when an active lifetime subscription exists", async () => {
      const planId = createId();
      const categoryId = createId();

      const subscriptionSnapshot = {
        plan_snapshot: {
          plan_id: planId,
          category_id: categoryId,
          name: {
            en: "premium-plan",
            ar: "premium-plan",
          },
          description: null,
          slug: "premium-plan",
          is_admin_only: false,
          pricing_snapshot: {
            pricing_id: createId(),
            code: "premium_monthly",
            name: "premium_monthly",
            target: PRICING_TARGETS.SUBSCRIPTION_PLAN,
            type: "fixed",
            amount: 5000,
            currency: "USD",
            interval: "monthly",
            duration_days: 30,
            free_trial_days: 0,
          },
        },
        entitlements_snapshot: [],
      };

      invoice.items = [
        {
          target: PRICING_TARGETS.SUBSCRIPTION_PLAN,
          referenceId: planId,
          quantity: 1,
          subscriptionSnapshot,
        },
      ];

      invoice.amountDue = {
        amount: 5000,
        currency: "USD",
      };

      updatedInvoice = {
        ...invoice,
        status: INVOICE_STATUSES.PAID,
        amountPaid: {
          amount: 5000,
          currency: "USD",
        },
        amountDue: {
          amount: 0,
          currency: "USD",
        },
      };

      mocks.recordInvoicePayment.mockResolvedValue(updatedInvoice);

      mocks.subscriptionFind.mockReturnValue(
        createQuery([
          {
            _id: createId(),
            user_id: userId,
            status: SUBSCRIPTION_STATUSES.ACTIVE,
            starts_at: new Date("2026-01-01T00:00:00.000Z"),
            expires_at: null,
            plan_snapshot: {
              category_id: createId(),
              is_admin_only: true,
            },
          },
        ]),
      );

      const input = validInput();
      input.amount.amount = 5000;

      await expect(payInvoiceWithWallet(input)).rejects.toMatchObject({
        code: "ACTIVE_LIFETIME_SUBSCRIPTION",
      });

      expect(mocks.subscriptionCreate).not.toHaveBeenCalled();
    });

    it("should reject commercial purchases when a scheduled lifetime subscription exists", async () => {
      const planId = createId();
      const categoryId = createId();

      const subscriptionSnapshot = {
        plan_snapshot: {
          plan_id: planId,
          category_id: categoryId,
          name: {
            en: "premium-plan",
            ar: "premium-plan",
          },
          description: null,
          slug: "premium-plan",
          is_admin_only: false,
          pricing_snapshot: {
            pricing_id: createId(),
            code: "premium_monthly",
            name: "premium_monthly",
            target: PRICING_TARGETS.SUBSCRIPTION_PLAN,
            type: "fixed",
            amount: 5000,
            currency: "USD",
            interval: "monthly",
            duration_days: 30,
            free_trial_days: 0,
          },
        },
        entitlements_snapshot: [],
      };

      invoice.items = [
        {
          target: PRICING_TARGETS.SUBSCRIPTION_PLAN,
          referenceId: planId,
          quantity: 1,
          subscriptionSnapshot,
        },
      ];

      invoice.amountDue = {
        amount: 5000,
        currency: "USD",
      };

      updatedInvoice = {
        ...invoice,
        status: INVOICE_STATUSES.PAID,
        amountPaid: {
          amount: 5000,
          currency: "USD",
        },
        amountDue: {
          amount: 0,
          currency: "USD",
        },
      };

      mocks.recordInvoicePayment.mockResolvedValue(updatedInvoice);

      mocks.subscriptionFind.mockReturnValue(
        createQuery([
          {
            _id: createId(),
            user_id: userId,
            status: SUBSCRIPTION_STATUSES.SCHEDULED,
            starts_at: new Date("2027-01-01T00:00:00.000Z"),
            expires_at: null,
            plan_snapshot: {
              category_id: createId(),
              is_admin_only: true,
            },
          },
        ]),
      );

      const input = validInput();
      input.amount.amount = 5000;

      await expect(payInvoiceWithWallet(input)).rejects.toMatchObject({
        code: "SCHEDULED_LIFETIME_SUBSCRIPTION",
      });

      expect(mocks.subscriptionCreate).not.toHaveBeenCalled();
    });
  });

  describe("Invoice Validation", () => {
    it("should reject an invoice that does not belong to the user", async () => {
      mocks.invoiceFindOne.mockReturnValue(createQuery(null));

      await expect(payInvoiceWithWallet(validInput())).rejects.toMatchObject({
        statusCode: 404,
        code: "INVOICE_NOT_FOUND",
      });

      expect(mocks.paymentCreate).not.toHaveBeenCalled();
      expect(mocks.debitWallet).not.toHaveBeenCalled();
      expect(mocks.redeemCouponForInvoice).not.toHaveBeenCalled();
    });

    it("should reject invoices that cannot receive payments", async () => {
      invoice.status = INVOICE_STATUSES.PAID;

      await expect(payInvoiceWithWallet(validInput())).rejects.toMatchObject({
        statusCode: 409,
        code: "INVOICE_NOT_PAYABLE",
      });

      expect(mocks.debitWallet).not.toHaveBeenCalled();
    });

    it("should reject a payment with a different currency", async () => {
      const input = validInput();

      input.amount.currency = "LBP";

      await expect(payInvoiceWithWallet(input)).rejects.toMatchObject({
        statusCode: 409,
        code: "PAYMENT_CURRENCY_MISMATCH",
      });

      expect(mocks.debitWallet).not.toHaveBeenCalled();
    });

    it("should reject an invoice without an outstanding balance", async () => {
      invoice.amountDue.amount = 0;

      await expect(payInvoiceWithWallet(validInput())).rejects.toMatchObject({
        statusCode: 409,
        code: "INVOICE_NO_AMOUNT_DUE",
      });

      expect(mocks.debitWallet).not.toHaveBeenCalled();
    });

    it("should reject payments exceeding the outstanding balance", async () => {
      const input = validInput();

      input.amount.amount = 15000;

      await expect(payInvoiceWithWallet(input)).rejects.toMatchObject({
        statusCode: 409,
        code: "PAYMENT_EXCEEDS_AMOUNT_DUE",
      });

      expect(mocks.debitWallet).not.toHaveBeenCalled();
    });
  });

  describe("Idempotency", () => {
    it("should return the existing payment without charging the wallet again", async () => {
      mocks.paymentFindOne.mockReturnValue(createQuery(payment));

      mocks.transactionFindOne.mockReturnValue(createQuery(transaction));

      const result = await payInvoiceWithWallet(validInput());

      expect(result).toEqual({
        payment,
        transaction,
        invoice,
        replayed: true,
      });

      expect(mocks.paymentCreate).not.toHaveBeenCalled();
      expect(mocks.debitWallet).not.toHaveBeenCalled();
      expect(mocks.recordInvoicePayment).not.toHaveBeenCalled();
      expect(mocks.redeemCouponForInvoice).not.toHaveBeenCalled();
      expect(mocks.subscriptionFind).not.toHaveBeenCalled();
      expect(mocks.subscriptionCreate).not.toHaveBeenCalled();
    });

    it("should reject reuse of an idempotency key for a different amount", async () => {
      mocks.paymentFindOne.mockReturnValue(createQuery(payment));

      const input = validInput();
      input.amount.amount = 7000;

      await expect(payInvoiceWithWallet(input)).rejects.toMatchObject({
        statusCode: 409,
        code: "IDEMPOTENCY_KEY_CONFLICT",
      });

      expect(mocks.debitWallet).not.toHaveBeenCalled();
    });

    it("should reject replay when the wallet ledger entry is missing", async () => {
      mocks.paymentFindOne.mockReturnValue(createQuery(payment));

      mocks.transactionFindOne.mockReturnValue(createQuery(null));

      await expect(payInvoiceWithWallet(validInput())).rejects.toMatchObject({
        statusCode: 500,
        code: "PAYMENT_LEDGER_INCONSISTENT",
      });

      expect(mocks.debitWallet).not.toHaveBeenCalled();
    });
  });

  describe("External Transaction Session", () => {
    it("should use the supplied active session without managing its lifecycle", async () => {
      const input = {
        ...validInput(),
        session,
      };

      const paymentQuery = createQuery(null);
      const invoiceQuery = createQuery(invoice);

      mocks.paymentFindOne.mockReturnValue(paymentQuery);
      mocks.invoiceFindOne.mockReturnValue(invoiceQuery);

      const result = await payInvoiceWithWallet(input);

      expect(result.replayed).toBe(false);

      expect(mongoose.startSession).not.toHaveBeenCalled();

      expect(session.withTransaction).not.toHaveBeenCalled();
      expect(session.endSession).not.toHaveBeenCalled();

      expect(paymentQuery.session).toHaveBeenCalledWith(session);
      expect(invoiceQuery.session).toHaveBeenCalledWith(session);

      expect(mocks.paymentCreate).toHaveBeenCalledWith(expect.any(Array), {
        session,
      });

      expect(mocks.debitWallet).toHaveBeenCalledWith(
        expect.objectContaining({ session }),
      );

      expect(mocks.recordInvoicePayment).toHaveBeenCalledWith(
        expect.objectContaining({ session }),
      );

      expect(mocks.redeemCouponForInvoice).toHaveBeenCalledWith({
        invoice,
        payment,
        session,
      });
    });

    it("should reject an invalid external session", async () => {
      await expect(
        payInvoiceWithWallet({
          ...validInput(),
          session: {},
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "TRANSACTION_SESSION_REQUIRED",
      });

      expect(mongoose.startSession).not.toHaveBeenCalled();
      expect(mocks.paymentCreate).not.toHaveBeenCalled();
    });

    it("should reject an external session without an active transaction", async () => {
      const inactiveSession = {
        inTransaction: vi.fn(() => false),
      };

      await expect(
        payInvoiceWithWallet({
          ...validInput(),
          session: inactiveSession,
        }),
      ).rejects.toMatchObject({
        statusCode: 409,
        code: "TRANSACTION_NOT_ACTIVE",
      });

      expect(mongoose.startSession).not.toHaveBeenCalled();
      expect(mocks.paymentCreate).not.toHaveBeenCalled();
    });
  });

  describe("Transaction Safety", () => {
    it("should not update the invoice when wallet debit fails", async () => {
      mocks.debitWallet.mockRejectedValue(
        new Error("Insufficient wallet balance."),
      );

      await expect(payInvoiceWithWallet(validInput())).rejects.toThrow(
        "Insufficient wallet balance.",
      );

      expect(mocks.paymentCreate).toHaveBeenCalledOnce();
      expect(mocks.debitWallet).toHaveBeenCalledOnce();
      expect(mocks.recordInvoicePayment).not.toHaveBeenCalled();
      expect(mocks.redeemCouponForInvoice).not.toHaveBeenCalled();

      expect(session.endSession).toHaveBeenCalledOnce();
    });

    it("should fail the entire payment when coupon redemption fails", async () => {
      mocks.redeemCouponForInvoice.mockRejectedValue(
        new Error("Coupon redemption failed."),
      );

      await expect(payInvoiceWithWallet(validInput())).rejects.toThrow(
        "Coupon redemption failed.",
      );

      expect(mocks.paymentCreate).toHaveBeenCalledOnce();
      expect(mocks.debitWallet).toHaveBeenCalledOnce();
      expect(mocks.recordInvoicePayment).toHaveBeenCalledOnce();
      expect(mocks.redeemCouponForInvoice).toHaveBeenCalledOnce();

      expect(session.endSession).toHaveBeenCalledOnce();
    });

    it("should release the session when an operation fails", async () => {
      mocks.recordInvoicePayment.mockRejectedValue(
        new Error("Invoice update failed."),
      );

      await expect(payInvoiceWithWallet(validInput())).rejects.toThrow(
        "Invoice update failed.",
      );

      expect(session.endSession).toHaveBeenCalledOnce();
    });

    it("should not end an external session when coupon redemption fails", async () => {
      mocks.redeemCouponForInvoice.mockRejectedValue(
        new Error("Coupon redemption failed."),
      );

      await expect(
        payInvoiceWithWallet({
          ...validInput(),
          session,
        }),
      ).rejects.toThrow("Coupon redemption failed.");

      expect(session.withTransaction).not.toHaveBeenCalled();
      expect(session.endSession).not.toHaveBeenCalled();
    });
  });
});
