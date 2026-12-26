import dns from "node:dns";
import mongoose from "mongoose";
import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import User from "../../models/personas/users/user/user.model.js";
import Wallet from "../../models/financial/wallet.model.js";
import Invoice from "../../models/financial/invoice.model.js";
import Payment from "../../models/financial/payment.model.js";
import Subscription from "../../models/subscription/subscription.model.js";
import Refund from "../../models/financial/refund.model.js";
import Transaction from "../../models/financial/transaction.model.js";

import {
  INVOICE_STATUSES,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  PRICING_INTERVALS,
  PRICING_TARGETS,
  PRICING_TYPES,
  REFUND_DECISIONS,
  REFUND_EXECUTION_STATUSES,
  REFUND_INITIATION_TYPES,
  REFUND_STATUSES,
  TRANSACTION_SOURCES,
  TRANSACTION_STATUSES,
  TRANSACTION_TYPES,
  WALLET_STATUSES,
} from "../../models/financial/financial.constants.js";

import {
  SUBSCRIPTION_SOURCES,
  SUBSCRIPTION_STATUSES,
} from "../../models/subscription/subscription.constants.js";

import {
  connectTestDatabase,
  disconnectTestDatabase,
} from "../../../tests/setup/testDatabase.js";

import { getOrCreateWallet, creditWallet } from "./wallet.service.js";

import {
  executeApprovedRefund,
  retryFailedRefundExecution,
} from "./refund.service.js";

const MONGODB_TEST_URI = process.env.MONGODB_TEST_URI;

const describeIntegration = describe.skipIf(!MONGODB_TEST_URI);

const createdIds = {
  users: [],
  subscriptions: [],
};

const uniqueValue = () => randomUUID().replaceAll("-", "");

const trackUser = (user) => {
  createdIds.users.push(user._id);
  return user;
};

const createUser = async () => {
  const user = await User.create({
    display_name: `Refund Integration ${uniqueValue().slice(0, 8)}`,
  });

  return trackUser(user);
};

const createInvoice = async (userId, amount = 10000) =>
  Invoice.create({
    invoiceNumber: `REF-${uniqueValue()}`,
    user: userId,

    items: [
      {
        description: "Refund integration test item",
        quantity: 1,
        unitPrice: {
          amount,
          currency: "USD",
        },
        total: {
          amount,
          currency: "USD",
        },
        target: null,
        referenceId: null,
      },
    ],

    currency: "USD",

    subtotal: {
      amount,
      currency: "USD",
    },

    discount: {
      amount: 0,
      currency: "USD",
    },

    tax: {
      amount: 0,
      currency: "USD",
    },

    total: {
      amount,
      currency: "USD",
    },

    amountPaid: {
      amount,
      currency: "USD",
    },

    amountDue: {
      amount: 0,
      currency: "USD",
    },

    status: INVOICE_STATUSES.PAID,
    issuedAt: new Date(),
    paidAt: new Date(),
  });

/**
 * Creates a real approved refund scenario:
 * User -> Wallet -> Invoice -> Successful Payment -> Approved Refund.
 *
 * Wallet funding is performed only through creditWallet().
 */
const createScenario = async ({
  walletBalance = 20000,
  invoiceAmount,
  paymentAmount = 10000,
  refundAmount = 4000,
} = {}) => {
  const user = await createUser();

  let wallet = await getOrCreateWallet({
    userId: user._id,
    currency: "USD",
  });

  if (walletBalance > 0) {
    await creditWallet({
      userId: user._id,
      amount: {
        amount: walletBalance,
        currency: "USD",
      },
      source: TRANSACTION_SOURCES.ADMIN_ADJUSTMENT,
      referenceId: new mongoose.Types.ObjectId(),
      idempotencyKey: `refund-test-seed:${uniqueValue()}`,
      description: "Refund integration test wallet funding",
    });
  }

  // Reload the wallet after funding to get its persisted state.
  wallet = await Wallet.findOne({
    user: user._id,
    currency: "USD",
  });

  const invoice = await createInvoice(user._id, invoiceAmount ?? paymentAmount);
  const payment = await Payment.create({
    invoice: invoice._id,
    user: user._id,
    amount: {
      amount: paymentAmount,
      currency: "USD",
    },
    refundedAmount: {
      amount: 0,
      currency: "USD",
    },
    method: PAYMENT_METHODS.WALLET,
    idempotencyKey: `refund-test-payment:${uniqueValue()}`,
    status: PAYMENT_STATUSES.SUCCEEDED,
    paidAt: new Date(),
  });

  const staffId = new mongoose.Types.ObjectId();

  const decision = {
    decision: REFUND_DECISIONS.APPROVED,
    decidedByStaff: staffId,
    decidedAt: new Date(),
    approvedAmount: {
      amount: refundAmount,
      currency: "USD",
    },
    reason: "Approved for integration testing.",
  };

  const refund = new Refund({
    payment: payment._id,
    user: user._id,
    initiationType: REFUND_INITIATION_TYPES.USER_REQUEST,
    requestedByUser: user._id,
    requestedAmount: {
      amount: refundAmount,
      currency: "USD",
    },
    approvedAmount: {
      amount: refundAmount,
      currency: "USD",
    },
    reasonCode: "integration_test",
    reason: "Refund integration test request.",
    status: REFUND_STATUSES.APPROVED,
    decision,
    decisionHistory: [decision],
    execution: {
      status: REFUND_EXECUTION_STATUSES.PENDING,
    },
  });

  await refund.save();

  // Maintain the same relationship established by the refund service.
  payment.refund = refund._id;
  await payment.save();

  return {
    user,
    wallet,
    invoice,
    payment,
    refund,
  };
};

const createSubscription = async ({
  userId,
  invoiceId,
  status = SUBSCRIPTION_STATUSES.SCHEDULED,
  cancellation = undefined,
}) => {
  const planId = new mongoose.Types.ObjectId();
  const categoryId = new mongoose.Types.ObjectId();
  const pricingId = new mongoose.Types.ObjectId();

  const subscription = await Subscription.create({
    user_id: userId,
    plan_id: planId,
    invoice_id: invoiceId,
    source: SUBSCRIPTION_SOURCES.PURCHASE,
    status,
    ...(cancellation ? { cancellation } : {}),
    starts_at: new Date(),
    expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    plan_snapshot: {
      plan_id: planId,
      category_id: categoryId,
      name: new Map([["en", "Integration Test Plan"]]),
      slug: `integration-test-${randomUUID()}`,
      is_admin_only: false,
      pricing: {
        pricing_id: pricingId,
        code: `integration-test-${randomUUID()}`,
        name: "Integration Test Pricing",
        target: PRICING_TARGETS.SUBSCRIPTION_PLAN,
        type: PRICING_TYPES.FIXED,
        amount: 10000,
        currency: "USD",
        interval: PRICING_INTERVALS.MONTHLY,
        duration_days: 30,
        free_trial_days: 0,
      },
    },
    entitlements_snapshot: [],
  });

  createdIds.subscriptions.push(subscription._id);

  return subscription;
};

const executeRefund = (refund) =>
  executeApprovedRefund({
    refundId: refund._id,
  });

const countRefundTransactions = (userId) =>
  Transaction.countDocuments({
    user: userId,
    source: TRANSACTION_SOURCES.REFUND,
  });

describeIntegration("Refund Service — Database Integration", () => {
  beforeAll(async () => {
    const dnsServers = process.env.MONGODB_DNS_SERVERS;

    if (dnsServers) {
      dns.setServers(dnsServers.split(",").map((server) => server.trim()));
    }

    if (
      !MONGODB_TEST_URI.startsWith("mongodb://") &&
      !MONGODB_TEST_URI.startsWith("mongodb+srv://")
    ) {
      throw new Error("Invalid MONGODB_TEST_URI.");
    }

    await connectTestDatabase();

    await Promise.all([
      User.init(),
      Wallet.init(),
      Invoice.init(),
      Payment.init(),
      Refund.init(),
      Transaction.init(),
    ]);
  }, 30000);

  afterAll(async () => {
    try {
      if (mongoose.connection.readyState === 1 && createdIds.users.length) {
        const userFilter = {
          user: { $in: createdIds.users },
        };

        // Refund records are removed before their referenced payments.
        await Refund.deleteMany(userFilter);

        if (createdIds.subscriptions.length) {
          await Subscription.deleteMany({
            _id: { $in: createdIds.subscriptions },
          });
        }

        await Payment.deleteMany(userFilter);

        await Invoice.deleteMany(userFilter);

        // Direct ledger cleanup is restricted to test-created users.
        await Transaction.collection.deleteMany(userFilter);

        await Wallet.deleteMany(userFilter);

        await User.deleteMany({
          _id: { $in: createdIds.users },
        });
      }
    } finally {
      await disconnectTestDatabase();
    }
  }, 30000);

  describe("Successful Refund Execution", () => {
    it("credits the wallet and completes a partial refund atomically", async () => {
      const { user, refund, payment } = await createScenario({
        walletBalance: 20000,
        paymentAmount: 10000,
        refundAmount: 4000,
      });

      const result = await executeRefund(refund);

      const [
        persistedRefund,
        persistedPayment,
        persistedWallet,
        refundTransaction,
      ] = await Promise.all([
        Refund.findById(refund._id),

        Payment.findById(payment._id),

        Wallet.findOne({
          user: user._id,
          currency: "USD",
        }),

        Transaction.findOne({
          user: user._id,
          source: TRANSACTION_SOURCES.REFUND,
          referenceId: refund._id,
        }),
      ]);

      expect(result.status).toBe(REFUND_STATUSES.COMPLETED);

      expect(persistedRefund.status).toBe(REFUND_STATUSES.COMPLETED);

      expect(persistedRefund.execution.status).toBe(
        REFUND_EXECUTION_STATUSES.COMPLETED,
      );

      expect(persistedRefund.execution.wallet).toEqual(persistedWallet._id);

      expect(persistedRefund.execution.transaction).toEqual(
        refundTransaction._id,
      );

      expect(persistedRefund.execution.completedAt).toBeInstanceOf(Date);

      expect(persistedPayment.refundedAmount.amount).toBe(4000);

      expect(persistedPayment.status).toBe(PAYMENT_STATUSES.PARTIALLY_REFUNDED);

      expect(persistedPayment.refund).toEqual(refund._id);

      expect(persistedPayment.refundedAt).toBeInstanceOf(Date);

      expect(persistedWallet.balance).toBe(24000);

      expect(refundTransaction).toBeTruthy();

      expect(refundTransaction.type).toBe(TRANSACTION_TYPES.CREDIT);

      expect(refundTransaction.status).toBe(TRANSACTION_STATUSES.COMPLETED);

      expect(refundTransaction.amount.amount).toBe(4000);

      expect(refundTransaction.amount.currency).toBe("USD");

      expect(refundTransaction.referenceId).toEqual(refund._id);
    });

    it("should refund the invoice and its subscriptions after a full invoice refund", async () => {
      const { user, invoice, refund } = await createScenario({
        invoiceAmount: 5000,
        paymentAmount: 5000,
        refundAmount: 5000,
      });

      const subscription = await createSubscription({
        userId: user._id,
        invoiceId: invoice._id,
      });

      await executeRefund(refund);

      const updatedInvoice = await Invoice.findById(invoice._id);
      const updatedSubscription = await Subscription.findById(subscription._id);

      expect(updatedInvoice.status).toBe(INVOICE_STATUSES.REFUNDED);

      expect(updatedSubscription.status).toBe(SUBSCRIPTION_STATUSES.REFUNDED);

      expect(updatedSubscription.refund).toMatchObject({
        refund_id: refund._id,
        reason: refund.reason,
      });

      expect(updatedSubscription.refund.refunded_at).toBeInstanceOf(Date);
    });

    it("marks the payment as fully refunded when the approved amount equals the payment amount", async () => {
      const { user, refund, payment } = await createScenario({
        walletBalance: 20000,
        paymentAmount: 10000,
        refundAmount: 10000,
      });

      await executeRefund(refund);

      const [persistedPayment, persistedWallet] = await Promise.all([
        Payment.findById(payment._id),

        Wallet.findOne({
          user: user._id,
          currency: "USD",
        }),
      ]);

      expect(persistedPayment.refundedAmount.amount).toBe(10000);

      expect(persistedPayment.status).toBe(PAYMENT_STATUSES.REFUNDED);

      expect(persistedWallet.balance).toBe(30000);

      expect(await countRefundTransactions(user._id)).toBe(1);
    });

    it("should not refund the invoice or its subscriptions after a partial refund", async () => {
      const { user, invoice, refund } = await createScenario({
        refundAmount: 4000,
      });

      const subscription = await createSubscription({
        userId: user._id,
        invoiceId: invoice._id,
      });

      await executeRefund(refund);

      const updatedInvoice = await Invoice.findById(invoice._id);
      const updatedSubscription = await Subscription.findById(subscription._id);

      expect(updatedInvoice.status).toBe(INVOICE_STATUSES.PAID);

      expect(updatedSubscription.status).toBe(SUBSCRIPTION_STATUSES.SCHEDULED);

      expect(updatedSubscription.refund).toBeNull();
    });

    it("should not refund the invoice or subscriptions when only one of multiple payments is refunded", async () => {
      const { user, invoice, refund } = await createScenario({
        paymentAmount: 10000,
        refundAmount: 5000,
      });

      const subscription = await createSubscription({
        userId: user._id,
        invoiceId: invoice._id,
      });

      const secondPayment = await Payment.create({
        invoice: invoice._id,
        user: user._id,
        amount: {
          amount: 5000,
          currency: "USD",
        },
        refundedAmount: {
          amount: 0,
          currency: "USD",
        },
        method: PAYMENT_METHODS.WALLET,
        idempotencyKey: `integration-${randomUUID()}`,
        status: PAYMENT_STATUSES.SUCCEEDED,
        paidAt: new Date(),
      });

      await executeRefund(refund);

      const updatedInvoice = await Invoice.findById(invoice._id);
      const updatedSubscription = await Subscription.findById(subscription._id);

      expect(updatedInvoice.status).toBe(INVOICE_STATUSES.PAID);

      expect(updatedSubscription.status).toBe(SUBSCRIPTION_STATUSES.SCHEDULED);

      expect(updatedSubscription.refund).toBeNull();

      expect(secondPayment.refundedAmount.amount).toBe(0);
    });

    it("should refund the invoice and subscriptions after all payments are fully refunded", async () => {
      const { user, invoice, refund } = await createScenario({
        invoiceAmount: 10000,
        paymentAmount: 5000,
        refundAmount: 5000,
      });

      const subscription = await createSubscription({
        userId: user._id,
        invoiceId: invoice._id,
      });

      const secondPayment = await Payment.create({
        invoice: invoice._id,
        user: user._id,
        amount: {
          amount: 5000,
          currency: "USD",
        },
        refundedAmount: {
          amount: 0,
          currency: "USD",
        },
        method: PAYMENT_METHODS.WALLET,
        idempotencyKey: `integration-${randomUUID()}`,
        status: PAYMENT_STATUSES.SUCCEEDED,
        paidAt: new Date(),
      });

      await executeRefund(refund);

      const invoiceAfterFirstRefund = await Invoice.findById(invoice._id);
      const subscriptionAfterFirstRefund = await Subscription.findById(
        subscription._id,
      );

      expect(invoiceAfterFirstRefund.status).toBe(INVOICE_STATUSES.PAID);
      expect(subscriptionAfterFirstRefund.status).toBe(
        SUBSCRIPTION_STATUSES.SCHEDULED,
      );

      const staffId = new mongoose.Types.ObjectId();

      const secondDecision = {
        decision: REFUND_DECISIONS.APPROVED,
        decidedByStaff: staffId,
        decidedAt: new Date(),
        approvedAmount: {
          amount: 5000,
          currency: "USD",
        },
        reason: "Approved for integration testing.",
      };

      const secondRefund = new Refund({
        payment: secondPayment._id,
        user: user._id,
        initiationType: REFUND_INITIATION_TYPES.USER_REQUEST,
        requestedByUser: user._id,
        requestedAmount: {
          amount: 5000,
          currency: "USD",
        },
        approvedAmount: {
          amount: 5000,
          currency: "USD",
        },
        reasonCode: "integration_test",
        reason: "Refund integration test request.",
        status: REFUND_STATUSES.APPROVED,
        decision: secondDecision,
        decisionHistory: [secondDecision],
        execution: {
          status: REFUND_EXECUTION_STATUSES.PENDING,
        },
      });

      await secondRefund.save();

      secondPayment.refund = secondRefund._id;
      await secondPayment.save();

      await executeRefund(secondRefund);

      const updatedInvoice = await Invoice.findById(invoice._id);
      const updatedSubscription = await Subscription.findById(subscription._id);

      expect(updatedInvoice.status).toBe(INVOICE_STATUSES.REFUNDED);

      expect(updatedSubscription.status).toBe(SUBSCRIPTION_STATUSES.REFUNDED);

      expect(updatedSubscription.refund).toMatchObject({
        refund_id: secondRefund._id,
        reason: secondRefund.reason,
      });

      expect(updatedSubscription.refund.refunded_at).toBeInstanceOf(Date);
    }, 30_000);

    it("should preserve cancellation audit when a cancelled subscription is fully refunded", async () => {
      const { user, invoice, refund } = await createScenario({
        refundAmount: 10000,
      });

      const cancellation = {
        cancelled_by_staff_id: new mongoose.Types.ObjectId(),
        cancelled_at: new Date(),
        reason: "Cancelled before invoice refund.",
      };

      const subscription = await createSubscription({
        userId: user._id,
        invoiceId: invoice._id,
        status: SUBSCRIPTION_STATUSES.CANCELLED,
        cancellation,
      });

      await executeRefund(refund);

      const updatedSubscription = await Subscription.findById(subscription._id);

      expect(updatedSubscription.status).toBe(SUBSCRIPTION_STATUSES.REFUNDED);

      expect(updatedSubscription.cancellation).toMatchObject({
        cancelled_by_staff_id: cancellation.cancelled_by_staff_id,
        reason: cancellation.reason,
      });

      expect(updatedSubscription.cancellation.cancelled_at).toEqual(
        cancellation.cancelled_at,
      );

      expect(updatedSubscription.refund).toMatchObject({
        refund_id: refund._id,
        reason: refund.reason,
      });
    });
  });

  describe("Idempotency", () => {
    it("does not credit the wallet twice when the same refund is executed again", async () => {
      const { user, refund, payment } = await createScenario({
        walletBalance: 20000,
        paymentAmount: 10000,
        refundAmount: 4000,
      });

      const firstResult = await executeRefund(refund);

      const secondResult = await executeRefund(refund);

      const [persistedWallet, persistedPayment] = await Promise.all([
        Wallet.findOne({
          user: user._id,
          currency: "USD",
        }),

        Payment.findById(payment._id),
      ]);

      expect(firstResult.status).toBe(REFUND_STATUSES.COMPLETED);

      expect(secondResult.status).toBe(REFUND_STATUSES.COMPLETED);

      expect(persistedWallet.balance).toBe(24000);

      expect(persistedPayment.refundedAmount.amount).toBe(4000);

      expect(await countRefundTransactions(user._id)).toBe(1);
    });
  });

  describe("Wallet Validation", () => {
    it("does not complete a refund when the wallet is frozen", async () => {
      const { user, wallet, refund, payment } = await createScenario();

      wallet.status = WALLET_STATUSES.FROZEN;
      await wallet.save();

      await expect(executeRefund(refund)).rejects.toMatchObject({
        statusCode: 409,
      });

      const [persistedRefund, persistedPayment, persistedWallet] =
        await Promise.all([
          Refund.findById(refund._id),

          Payment.findById(payment._id),

          Wallet.findOne({
            user: user._id,
            currency: "USD",
          }),
        ]);

      expect(persistedRefund.status).toBe(REFUND_STATUSES.APPROVED);

      expect(persistedRefund.execution.status).toBe(
        REFUND_EXECUTION_STATUSES.FAILED,
      );

      expect(persistedRefund.execution.attempts).toBe(1);

      expect(persistedRefund.execution.lastErrorMessage).toBeTruthy();

      expect(persistedPayment.status).toBe(PAYMENT_STATUSES.SUCCEEDED);

      expect(persistedPayment.refundedAmount.amount).toBe(0);

      expect(persistedWallet.balance).toBe(20000);

      expect(await countRefundTransactions(user._id)).toBe(0);
    });

    it("successfully retries a failed refund after the wallet is reactivated", async () => {
      const { user, wallet, refund, payment } = await createScenario();

      wallet.status = WALLET_STATUSES.FROZEN;
      await wallet.save();

      await expect(executeRefund(refund)).rejects.toMatchObject({
        statusCode: 409,
      });

      const failedRefund = await Refund.findById(refund._id);

      expect(failedRefund.execution.status).toBe(
        REFUND_EXECUTION_STATUSES.FAILED,
      );

      const activeWallet = await Wallet.findById(wallet._id);

      activeWallet.status = WALLET_STATUSES.ACTIVE;
      await activeWallet.save();

      const retryResult = await retryFailedRefundExecution({
        refundId: refund._id,
      });

      const [persistedRefund, persistedPayment, persistedWallet] =
        await Promise.all([
          Refund.findById(refund._id),

          Payment.findById(payment._id),

          Wallet.findOne({
            user: user._id,
            currency: "USD",
          }),
        ]);

      expect(retryResult.status).toBe(REFUND_STATUSES.COMPLETED);

      expect(persistedRefund.status).toBe(REFUND_STATUSES.COMPLETED);

      expect(persistedRefund.execution.status).toBe(
        REFUND_EXECUTION_STATUSES.COMPLETED,
      );

      expect(persistedRefund.execution.attempts).toBe(2);

      expect(persistedPayment.refundedAmount.amount).toBe(4000);

      expect(persistedWallet.balance).toBe(24000);

      expect(await countRefundTransactions(user._id)).toBe(1);
    });
  });

  describe("Transaction Rollback", () => {
    it("rolls back the wallet credit and ledger entry if payment saving fails", async () => {
      const { user, refund, payment } = await createScenario();

      const saveSpy = vi
        .spyOn(Payment.prototype, "save")
        .mockRejectedValueOnce(new Error("Simulated payment update failure."));

      try {
        await expect(executeRefund(refund)).rejects.toThrow(
          "Simulated payment update failure.",
        );
      } finally {
        saveSpy.mockRestore();
      }

      const [persistedRefund, persistedPayment, persistedWallet] =
        await Promise.all([
          Refund.findById(refund._id),

          Payment.findById(payment._id),

          Wallet.findOne({
            user: user._id,
            currency: "USD",
          }),
        ]);

      expect(persistedRefund.status).toBe(REFUND_STATUSES.APPROVED);

      expect(persistedRefund.execution.status).toBe(
        REFUND_EXECUTION_STATUSES.FAILED,
      );

      expect(persistedPayment.status).toBe(PAYMENT_STATUSES.SUCCEEDED);

      expect(persistedPayment.refundedAmount.amount).toBe(0);

      expect(persistedWallet.balance).toBe(20000);

      expect(await countRefundTransactions(user._id)).toBe(0);
    });

    it("rolls back the wallet and payment updates if refund saving fails", async () => {
      const { user, refund, payment } = await createScenario();

      const saveSpy = vi
        .spyOn(Refund.prototype, "save")
        .mockRejectedValueOnce(
          new Error("Simulated refund completion failure."),
        );

      try {
        await expect(executeRefund(refund)).rejects.toThrow(
          "Simulated refund completion failure.",
        );
      } finally {
        saveSpy.mockRestore();
      }

      const [persistedRefund, persistedPayment, persistedWallet] =
        await Promise.all([
          Refund.findById(refund._id),

          Payment.findById(payment._id),

          Wallet.findOne({
            user: user._id,
            currency: "USD",
          }),
        ]);

      expect(persistedRefund.status).toBe(REFUND_STATUSES.APPROVED);

      expect(persistedRefund.execution.status).toBe(
        REFUND_EXECUTION_STATUSES.FAILED,
      );

      expect(persistedPayment.status).toBe(PAYMENT_STATUSES.SUCCEEDED);

      expect(persistedPayment.refundedAmount.amount).toBe(0);

      expect(persistedWallet.balance).toBe(20000);

      expect(await countRefundTransactions(user._id)).toBe(0);
    });
  });

  describe("Concurrent Execution", () => {
    it("does not credit the wallet twice when the same refund executes concurrently", async () => {
      const { user, refund, payment } = await createScenario();

      const results = await Promise.allSettled([
        executeRefund(refund),
        executeRefund(refund),
      ]);

      const [persistedRefund, persistedPayment, persistedWallet] =
        await Promise.all([
          Refund.findById(refund._id),

          Payment.findById(payment._id),

          Wallet.findOne({
            user: user._id,
            currency: "USD",
          }),
        ]);

      // At least one execution must complete successfully.
      expect(results.some((result) => result.status === "fulfilled")).toBe(
        true,
      );

      expect(persistedRefund.status).toBe(REFUND_STATUSES.COMPLETED);

      expect(persistedRefund.execution.status).toBe(
        REFUND_EXECUTION_STATUSES.COMPLETED,
      );

      expect(persistedPayment.refundedAmount.amount).toBe(4000);

      expect(persistedPayment.status).toBe(PAYMENT_STATUSES.PARTIALLY_REFUNDED);

      expect(persistedWallet.balance).toBe(24000);

      expect(await countRefundTransactions(user._id)).toBe(1);
    });
  });
});
