import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import dns from "node:dns";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import Invoice from "../../models/financial/invoice.model.js";
import Payment from "../../models/financial/payment.model.js";
import Transaction from "../../models/financial/transaction.model.js";
import Wallet from "../../models/financial/wallet.model.js";
import User from "../../models/personas/users/user/user.model.js";

import Coupon from "../../models/financial/coupon.model.js";
import CouponAssignment from "../../models/financial/couponAssignment.model.js";
import CouponRedemption from "../../models/financial/couponRedemption.model.js";
import CouponReservation from "../../models/financial/couponReservation.model.js";
import Pricing from "../../models/financial/pricing.model.js";

import { createInvoice as createInvoiceWithService } from "./invoice.service.js";

import {
  COUPON_TYPES,
  PRICING_INTERVALS,
  PRICING_TARGETS,
  PRICING_TYPES,
} from "../../models/financial/financial.constants.js";

import { createInvoice as createInvoiceWithPricing } from "./invoice.service.js";

import {
  INVOICE_STATUSES,
  PAYMENT_STATUSES,
  TRANSACTION_SOURCES,
  TRANSACTION_STATUSES,
  TRANSACTION_TYPES,
  WALLET_STATUSES,
} from "../../models/financial/financial.constants.js";

import {
  connectTestDatabase,
  disconnectTestDatabase,
} from "../../../tests/setup/testDatabase.js";

import { creditWallet, getOrCreateWallet } from "./wallet.service.js";

import { payInvoiceWithWallet } from "./payment.service.js";

const MONGODB_TEST_URI = process.env.MONGODB_TEST_URI;

const describeIntegration = describe.skipIf(!MONGODB_TEST_URI);

const createdIds = {
  users: [],
  wallets: [],
  invoices: [],
  payments: [],
  pricings: [],
  coupons: [],
  couponAssignments: [],
};

let couponIntegrationPricing = null;

const uniqueValue = () => randomUUID().replaceAll("-", "");

const track = (collection, document) => {
  createdIds[collection].push(document._id);
  return document;
};

const createUser = async () => {
  const user = await User.create({
    display_name: `Payment Integration ${uniqueValue().slice(0, 8)}`,
  });

  return track("users", user);
};

const createInvoice = async (userId, amount = 10000) => {
  const invoice = await Invoice.create({
    invoiceNumber: `PAY-${uniqueValue()}`,
    user: userId,

    items: [
      {
        description: "Payment integration test item",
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
      amount: 0,
      currency: "USD",
    },

    amountDue: {
      amount,
      currency: "USD",
    },

    status: INVOICE_STATUSES.OPEN,
    issuedAt: new Date(),
  });

  return track("invoices", invoice);
};

const createScenario = async ({
  walletBalance = 20000,
  invoiceAmount = 10000,
} = {}) => {
  const user = await createUser();

  const wallet = await getOrCreateWallet({
    userId: user._id,
    currency: "USD",
  });

  track("wallets", wallet);

  // Seed the test wallet through the wallet service.
  if (walletBalance > 0) {
    await creditWallet({
      userId: user._id,
      amount: {
        amount: walletBalance,
        currency: "USD",
      },
      source: TRANSACTION_SOURCES.ADMIN_ADJUSTMENT,
      referenceId: new mongoose.Types.ObjectId(),
      idempotencyKey: `payment-test-seed:${uniqueValue()}`,
      description: "Payment integration test wallet funding",
    });
  }

  const invoice = await createInvoice(user._id, invoiceAmount);

  return {
    user,
    wallet,
    invoice,
  };
};

const createCouponScenario = async ({
  walletBalance = 20000,
  invoiceAmount = 10000,
  grantedQuantity = 2,
  usageLimit = 5,
} = {}) => {
  const user = await createUser();

  const wallet = await getOrCreateWallet({
    userId: user._id,
    currency: "USD",
  });

  track("wallets", wallet);

  if (walletBalance > 0) {
    await creditWallet({
      userId: user._id,
      amount: {
        amount: walletBalance,
        currency: "USD",
      },
      source: TRANSACTION_SOURCES.ADMIN_ADJUSTMENT,
      referenceId: new mongoose.Types.ObjectId(),
      idempotencyKey: `coupon-payment-seed:${uniqueValue()}`,
      description: "Coupon payment integration test wallet funding",
    });
  }

  const target = PRICING_TARGETS.SEARCH_SUBSCRIPTION;

  const pricing = await Pricing.create({
    code: `coupon-test-${uniqueValue()}`,
    name: "Coupon integration test pricing",
    target,
    type: PRICING_TYPES.FIXED,
    amount: invoiceAmount,
    currency: "USD",
    interval: PRICING_INTERVALS.ONE_TIME,
    isActive: true,
    effectiveFrom: new Date(Date.now() - 60_000),
    effectiveUntil: null,
  });

  track("pricings", pricing);

  const couponCode = `TEST${uniqueValue().slice(0, 20).toUpperCase()}`;

  const coupon = await Coupon.create({
    code: couponCode,
    type: COUPON_TYPES.PERCENTAGE,
    discountRateBps: 1000,
    currency: "USD",
    applicableTargets: [target],
    usageLimit,
    usageCount: 0,
    reservedUsageCount: 0,
    validFrom: new Date(Date.now() - 60_000),
    validUntil: null,
    isActive: true,
    minimumPurchase: 0,
  });

  track("coupons", coupon);

  const assignment = await CouponAssignment.create({
    coupon: coupon._id,
    user: user._id,
    grantedQuantity,
    remainingQuantity: grantedQuantity,
    reservedQuantity: 0,
    status: "active",
    assignedAt: new Date(),
    validFrom: new Date(Date.now() - 60_000),
    validUntil: null,
  });

  track("couponAssignments", assignment);

  let invoice;

  const session = await mongoose.startSession();

  try {
    await session.withTransaction(async () => {
      invoice = await createInvoiceWithPricing({
        userId: user._id,
        currency: "USD",
        couponCode,
        items: [
          {
            description: "Coupon integration test subscription",
            target,
            quantity: 1,
          },
        ],
        session,
      });
    });
  } finally {
    await session.endSession();
  }

  track("invoices", invoice);

  return {
    user,
    wallet,
    invoice,
    pricing,
    coupon,
    assignment,
    couponCode,
  };
};

const createCouponInvoiceScenario = async ({
  walletBalance = 20000,
  pricingAmount = 10000,
  discountAmount = 1000,
  grantedQuantity = 2,
  usageLimit = 5,
} = {}) => {
  const user = await createUser();

  const wallet = await getOrCreateWallet({
    userId: user._id,
    currency: "USD",
  });

  track("wallets", wallet);

  if (walletBalance > 0) {
    await creditWallet({
      userId: user._id,
      amount: {
        amount: walletBalance,
        currency: "USD",
      },
      source: TRANSACTION_SOURCES.ADMIN_ADJUSTMENT,
      referenceId: new mongoose.Types.ObjectId(),
      idempotencyKey: `coupon-test-seed:${uniqueValue()}`,
      description: "Coupon integration test wallet funding",
    });
  }

  const now = new Date();

let pricing = couponIntegrationPricing;

if (!pricing) {
  pricing = await Pricing.create({
    code: `coupon-test-${uniqueValue()}`,
    name: "Coupon Integration Test Pricing",
    target: PRICING_TARGETS.SEARCH_SUBSCRIPTION,
    type: PRICING_TYPES.FIXED,
    amount: pricingAmount,
    currency: "USD",
    interval: PRICING_INTERVALS.ONE_TIME,
    isActive: true,
    effectiveFrom: new Date(now.getTime() - 60_000),
    effectiveUntil: null,
  });

  couponIntegrationPricing = pricing;

  track("pricings", pricing);
}

track("pricings", pricing);

  track("pricings", pricing);

  const couponCode = `TEST${uniqueValue().slice(0, 12).toUpperCase()}`;

  const coupon = await Coupon.create({
    code: couponCode,
    type: COUPON_TYPES.FIXED,
    discountAmount,
    currency: "USD",
    applicableTargets: [PRICING_TARGETS.SEARCH_SUBSCRIPTION],
    minimumPurchase: 0,
    usageLimit,
    usageCount: 0,
    reservedUsageCount: 0,
    validFrom: new Date(now.getTime() - 60_000),
    validUntil: null,
    isActive: true,
    createdBy: user._id,
  });

  track("coupons", coupon);

  const assignment = await CouponAssignment.create({
    coupon: coupon._id,
    user: user._id,
    grantedQuantity,
    remainingQuantity: grantedQuantity,
    reservedQuantity: 0,
    status: "active",
    assignedAt: new Date(now.getTime() - 60_000),
    validFrom: new Date(now.getTime() - 60_000),
    validUntil: null,
    assignedBy: null,
  });

  track("couponAssignments", assignment);

  let invoice;

  const session = await mongoose.startSession();

  try {
    await session.withTransaction(async () => {
      invoice = await createInvoiceWithService({
        userId: user._id,
        currency: "USD",
        items: [
          {
            target: PRICING_TARGETS.SEARCH_SUBSCRIPTION,
            description: "Coupon integration test subscription",
            quantity: 1,
          },
        ],
        couponCode,
        session,
      });
    });
  } finally {
    await session.endSession();
  }

  track("invoices", invoice);

  return {
    user,
    wallet,
    pricing,
    coupon,
    assignment,
    invoice,
  };
};

const pay = ({
  invoice,
  user,
  amount = 5000,
  idempotencyKey = uniqueValue(),
}) =>
  payInvoiceWithWallet({
    invoiceId: invoice._id,
    userId: user._id,
    amount: {
      amount,
      currency: "USD",
    },
    idempotencyKey,
  });

describeIntegration("Payment Service — Database Integration", () => {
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
      Transaction.init(),

      Pricing.init(),
      Coupon.init(),
      CouponAssignment.init(),
      CouponReservation.init(),
      CouponRedemption.init(),
    ]);
  }, 30000);

  afterAll(async () => {
    try {
      if (mongoose.connection.readyState === 1) {
        if (createdIds.users.length) {
          const userFilter = {
            user: { $in: createdIds.users },
          };

          const invoiceFilter = {
            invoice: { $in: createdIds.invoices },
          };

          // Delete coupon redemption and reservation records first.
          await CouponRedemption.deleteMany(userFilter);
          await CouponReservation.deleteMany(userFilter);

          // Delete user coupon assignments.
          await CouponAssignment.deleteMany(userFilter);

          // Delete test-created coupons.
          if (createdIds.coupons.length) {
            await Coupon.deleteMany({
              _id: { $in: createdIds.coupons },
            });
          }

          // Delete test-created pricing rules.
          if (createdIds.pricings.length) {
            await Pricing.deleteMany({
              _id: { $in: createdIds.pricings },
            });
          }

          await CouponRedemption.deleteMany(invoiceFilter);
          await CouponReservation.deleteMany(invoiceFilter);

          if (createdIds.couponAssignments.length) {
            await CouponAssignment.deleteMany({
              _id: { $in: createdIds.couponAssignments },
            });
          }

          if (createdIds.coupons.length) {
            await Coupon.deleteMany({
              _id: { $in: createdIds.coupons },
            });
          }

          if (createdIds.pricings.length) {
            await Pricing.deleteMany({
              _id: { $in: createdIds.pricings },
            });
          }

          // Delete payments belonging to test-created users.
          await Payment.deleteMany(userFilter);

          // Delete invoices belonging to test-created users.
          await Invoice.deleteMany(userFilter);

          // Transaction records are immutable in normal application flows.
          // Direct collection cleanup is restricted to test-created users.
          await Transaction.collection.deleteMany(userFilter);

          await Wallet.deleteMany(userFilter);

          await User.deleteMany({
            _id: { $in: createdIds.users },
          });
        }
      }
    } finally {
      await disconnectTestDatabase();
    }
  }, 30000);

  describe("Successful Payments", () => {
    it("debits the wallet and settles the invoice atomically", async () => {
      const { user, invoice } = await createScenario();

      const result = await pay({
        invoice,
        user,
        amount: 5000,
      });

      const [persistedPayment, persistedInvoice, persistedWallet] =
        await Promise.all([
          Payment.findById(result.payment._id),

          Invoice.findById(invoice._id),

          Wallet.findOne({
            user: user._id,
            currency: "USD",
          }),
        ]);

      const paymentTransaction = await Transaction.findOne({
        user: user._id,
        source: TRANSACTION_SOURCES.PAYMENT,
        referenceId: result.payment._id,
        type: TRANSACTION_TYPES.DEBIT,
      });

      expect(result.replayed).toBe(false);

      expect(persistedPayment.status).toBe(PAYMENT_STATUSES.SUCCEEDED);

      expect(persistedPayment.amount.amount).toBe(5000);

      expect(persistedInvoice.amountPaid.amount).toBe(5000);
      expect(persistedInvoice.amountDue.amount).toBe(5000);

      expect(persistedInvoice.status).toBe(INVOICE_STATUSES.PARTIALLY_PAID);

      expect(persistedWallet.balance).toBe(15000);

      expect(paymentTransaction).toBeTruthy();

      expect(paymentTransaction.status).toBe(TRANSACTION_STATUSES.COMPLETED);

      expect(paymentTransaction.amount.amount).toBe(5000);
    });

    it("marks the invoice as paid when its remaining balance is settled", async () => {
      const { user, invoice } = await createScenario({
        walletBalance: 20000,
        invoiceAmount: 10000,
      });

      await pay({
        invoice,
        user,
        amount: 10000,
      });

      const persistedInvoice = await Invoice.findById(invoice._id);

      expect(persistedInvoice.amountPaid.amount).toBe(10000);
      expect(persistedInvoice.amountDue.amount).toBe(0);

      expect(persistedInvoice.status).toBe(INVOICE_STATUSES.PAID);

      expect(persistedInvoice.paidAt).toBeInstanceOf(Date);
    });

    it("supports multiple partial payments against the same invoice", async () => {
      const { user, invoice } = await createScenario({
        walletBalance: 20000,
        invoiceAmount: 10000,
      });

      await pay({
        invoice,
        user,
        amount: 3000,
      });

      await pay({
        invoice,
        user,
        amount: 4000,
      });

      const persistedInvoice = await Invoice.findById(invoice._id);

      const paymentsCount = await Payment.countDocuments({
        invoice: invoice._id,
        user: user._id,
      });

      expect(persistedInvoice.amountPaid.amount).toBe(7000);
      expect(persistedInvoice.amountDue.amount).toBe(3000);

      expect(persistedInvoice.status).toBe(INVOICE_STATUSES.PARTIALLY_PAID);

      expect(paymentsCount).toBe(2);
    });
  });

  describe("Wallet Validation", () => {
    it("does not create financial records when the wallet has insufficient funds", async () => {
      const { user, invoice } = await createScenario({
        walletBalance: 2000,
        invoiceAmount: 10000,
      });

      await expect(
        pay({
          invoice,
          user,
          amount: 5000,
        }),
      ).rejects.toMatchObject({
        statusCode: 409,
      });

      const [
        paymentCount,
        paymentTransactionCount,
        persistedInvoice,
        persistedWallet,
      ] = await Promise.all([
        Payment.countDocuments({
          invoice: invoice._id,
        }),

        Transaction.countDocuments({
          user: user._id,
          source: TRANSACTION_SOURCES.PAYMENT,
        }),

        Invoice.findById(invoice._id),

        Wallet.findOne({
          user: user._id,
          currency: "USD",
        }),
      ]);

      expect(paymentCount).toBe(0);
      expect(paymentTransactionCount).toBe(0);

      expect(persistedInvoice.amountPaid.amount).toBe(0);
      expect(persistedInvoice.amountDue.amount).toBe(10000);

      expect(persistedWallet.balance).toBe(2000);
    });

    it("does not charge a frozen wallet", async () => {
      const { user, invoice, wallet } = await createScenario();

      wallet.status = WALLET_STATUSES.FROZEN;
      await wallet.save();

      await expect(
        pay({
          invoice,
          user,
          amount: 5000,
        }),
      ).rejects.toMatchObject({
        statusCode: 409,
      });

      expect(
        await Payment.countDocuments({
          invoice: invoice._id,
        }),
      ).toBe(0);

      expect(
        await Transaction.countDocuments({
          user: user._id,
          source: TRANSACTION_SOURCES.PAYMENT,
        }),
      ).toBe(0);

      const persistedInvoice = await Invoice.findById(invoice._id);

      expect(persistedInvoice.amountPaid.amount).toBe(0);
    });
  });

  describe("Idempotency", () => {
    it("does not charge the wallet twice when the same request is retried", async () => {
      const { user, invoice } = await createScenario();

      const idempotencyKey = uniqueValue();

      const firstResult = await pay({
        invoice,
        user,
        amount: 5000,
        idempotencyKey,
      });

      const secondResult = await pay({
        invoice,
        user,
        amount: 5000,
        idempotencyKey,
      });

      const persistedWallet = await Wallet.findOne({
        user: user._id,
        currency: "USD",
      });

      expect(firstResult.replayed).toBe(false);
      expect(secondResult.replayed).toBe(true);

      expect(secondResult.payment._id.toString()).toBe(
        firstResult.payment._id.toString(),
      );

      expect(persistedWallet.balance).toBe(15000);

      expect(
        await Payment.countDocuments({
          invoice: invoice._id,
        }),
      ).toBe(1);

      expect(
        await Transaction.countDocuments({
          user: user._id,
          source: TRANSACTION_SOURCES.PAYMENT,
        }),
      ).toBe(1);
    });

    it("handles concurrent requests using the same idempotency key", async () => {
      const { user, invoice } = await createScenario();

      const idempotencyKey = uniqueValue();

      const results = await Promise.all([
        pay({
          invoice,
          user,
          amount: 5000,
          idempotencyKey,
        }),

        pay({
          invoice,
          user,
          amount: 5000,
          idempotencyKey,
        }),
      ]);

      const persistedWallet = await Wallet.findOne({
        user: user._id,
        currency: "USD",
      });

      expect(results).toHaveLength(2);

      expect(
        results.filter((result) => result.replayed === false),
      ).toHaveLength(1);

      expect(results.filter((result) => result.replayed === true)).toHaveLength(
        1,
      );

      expect(persistedWallet.balance).toBe(15000);

      expect(
        await Payment.countDocuments({
          invoice: invoice._id,
        }),
      ).toBe(1);

      expect(
        await Transaction.countDocuments({
          user: user._id,
          source: TRANSACTION_SOURCES.PAYMENT,
        }),
      ).toBe(1);
    });
  });

  describe("Coupon Payment Integration", () => {
    it("reserves one assignment use and one global campaign slot when creating an invoice", async () => {
      const { user, coupon, assignment, invoice } =
        await createCouponInvoiceScenario();

      const [persistedCoupon, persistedAssignment, reservation] =
        await Promise.all([
          Coupon.findById(coupon._id),

          CouponAssignment.findById(assignment._id),

          CouponReservation.findOne({
            invoice: invoice._id,
          }),
        ]);

      expect(invoice.total.amount).toBe(9000);
      expect(invoice.discount.amount).toBe(1000);

      expect(reservation).toBeTruthy();
      expect(reservation.user.toString()).toBe(user._id.toString());
      expect(reservation.status).toBe("reserved");

      expect(persistedAssignment.remainingQuantity).toBe(1);
      expect(persistedAssignment.reservedQuantity).toBe(1);

      expect(persistedCoupon.usageCount).toBe(0);
      expect(persistedCoupon.reservedUsageCount).toBe(1);
    });

    it("redeems the reservation after the first successful partial payment", async () => {
      const { user, coupon, assignment, invoice } =
        await createCouponInvoiceScenario();

      const paymentResult = await pay({
        invoice,
        user,
        amount: 3000,
      });

      const [
        persistedCoupon,
        persistedAssignment,
        reservation,
        redemption,
        persistedInvoice,
      ] = await Promise.all([
        Coupon.findById(coupon._id),

        CouponAssignment.findById(assignment._id),

        CouponReservation.findOne({
          invoice: invoice._id,
        }),

        CouponRedemption.findOne({
          invoice: invoice._id,
        }),

        Invoice.findById(invoice._id),
      ]);

      expect(paymentResult.replayed).toBe(false);

      expect(persistedInvoice.status).toBe(INVOICE_STATUSES.PARTIALLY_PAID);

      expect(persistedInvoice.amountPaid.amount).toBe(3000);

      expect(reservation.status).toBe("redeemed");
      expect(reservation.redeemedAt).toBeInstanceOf(Date);

      expect(redemption).toBeTruthy();
      expect(redemption.payment.toString()).toBe(
        paymentResult.payment._id.toString(),
      );

      expect(redemption.discount.amount).toBe(1000);
      expect(redemption.couponCode).toBe(coupon.code);

      expect(persistedAssignment.remainingQuantity).toBe(1);
      expect(persistedAssignment.reservedQuantity).toBe(0);

      expect(persistedCoupon.usageCount).toBe(1);
      expect(persistedCoupon.reservedUsageCount).toBe(0);
    });

    it("does not redeem the coupon again after subsequent partial payments", async () => {
      const { user, coupon, assignment, invoice } =
        await createCouponInvoiceScenario();

      await pay({
        invoice,
        user,
        amount: 3000,
      });

      await pay({
        invoice,
        user,
        amount: 3000,
      });

      const [
        persistedCoupon,
        persistedAssignment,
        redemptionCount,
        paymentCount,
        persistedInvoice,
      ] = await Promise.all([
        Coupon.findById(coupon._id),

        CouponAssignment.findById(assignment._id),

        CouponRedemption.countDocuments({
          invoice: invoice._id,
        }),

        Payment.countDocuments({
          invoice: invoice._id,
        }),

        Invoice.findById(invoice._id),
      ]);

      expect(paymentCount).toBe(2);
      expect(redemptionCount).toBe(1);

      expect(persistedInvoice.amountPaid.amount).toBe(6000);
      expect(persistedInvoice.amountDue.amount).toBe(3000);

      expect(persistedCoupon.usageCount).toBe(1);
      expect(persistedCoupon.reservedUsageCount).toBe(0);

      expect(persistedAssignment.remainingQuantity).toBe(1);
      expect(persistedAssignment.reservedQuantity).toBe(0);
    });

    it("rolls back coupon redemption and all payment changes if redemption creation fails", async () => {
      const { user, coupon, assignment, invoice } =
        await createCouponInvoiceScenario();

      const createRedemptionSpy = vi
        .spyOn(CouponRedemption, "create")
        .mockRejectedValueOnce(
          new Error("Simulated coupon redemption failure."),
        );

      try {
        await expect(
          pay({
            invoice,
            user,
            amount: 3000,
          }),
        ).rejects.toThrow("Simulated coupon redemption failure.");
      } finally {
        createRedemptionSpy.mockRestore();
      }

      const [
        persistedCoupon,
        persistedAssignment,
        reservation,
        redemptionCount,
        paymentCount,
        paymentTransactionCount,
        persistedInvoice,
        persistedWallet,
      ] = await Promise.all([
        Coupon.findById(coupon._id),

        CouponAssignment.findById(assignment._id),

        CouponReservation.findOne({
          invoice: invoice._id,
        }),

        CouponRedemption.countDocuments({
          invoice: invoice._id,
        }),

        Payment.countDocuments({
          invoice: invoice._id,
        }),

        Transaction.countDocuments({
          user: user._id,
          source: TRANSACTION_SOURCES.PAYMENT,
        }),

        Invoice.findById(invoice._id),

        Wallet.findOne({
          user: user._id,
          currency: "USD",
        }),
      ]);

      // The original invoice reservation must remain intact.
      expect(reservation.status).toBe("reserved");

      expect(persistedAssignment.remainingQuantity).toBe(1);
      expect(persistedAssignment.reservedQuantity).toBe(1);

      expect(persistedCoupon.usageCount).toBe(0);
      expect(persistedCoupon.reservedUsageCount).toBe(1);

      // No payment or redemption records may survive the failed transaction.
      expect(redemptionCount).toBe(0);
      expect(paymentCount).toBe(0);
      expect(paymentTransactionCount).toBe(0);

      expect(persistedInvoice.amountPaid.amount).toBe(0);
      expect(persistedInvoice.amountDue.amount).toBe(9000);

      expect(persistedWallet.balance).toBe(20000);
    });
  });

  describe("Transaction Rollback", () => {
    it("rolls back payment and wallet debit if invoice settlement fails", async () => {
      const { user, invoice } = await createScenario();

      const saveSpy = vi
        .spyOn(Invoice.prototype, "save")
        .mockRejectedValueOnce(
          new Error("Simulated invoice settlement failure."),
        );

      try {
        await expect(
          pay({
            invoice,
            user,
            amount: 5000,
          }),
        ).rejects.toThrow("Simulated invoice settlement failure.");
      } finally {
        saveSpy.mockRestore();
      }

      const [
        paymentCount,
        paymentTransactionCount,
        persistedInvoice,
        persistedWallet,
      ] = await Promise.all([
        Payment.countDocuments({
          invoice: invoice._id,
        }),

        Transaction.countDocuments({
          user: user._id,
          source: TRANSACTION_SOURCES.PAYMENT,
        }),

        Invoice.findById(invoice._id),

        Wallet.findOne({
          user: user._id,
          currency: "USD",
        }),
      ]);

      expect(paymentCount).toBe(0);
      expect(paymentTransactionCount).toBe(0);

      expect(persistedInvoice.amountPaid.amount).toBe(0);
      expect(persistedInvoice.amountDue.amount).toBe(10000);

      expect(persistedWallet.balance).toBe(20000);
    });
  });
});
