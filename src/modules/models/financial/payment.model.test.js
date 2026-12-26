
import { describe, expect, it } from "vitest";

import mongoose from "mongoose";

import {
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
} from "./financial.constants.js";

import Payment from "./payment.model.js";

const createValidPayment = (overrides = {}) => ({
  invoice: new mongoose.Types.ObjectId(),
  user: new mongoose.Types.ObjectId(),

  amount: {
    amount: 10000,
    currency: "USD",
  },

  method: Object.values(PAYMENT_METHODS)[0],

  idempotencyKey: "payment-test-001",

  ...overrides,
});

const expectInvalid = async (document, path) => {
  try {
    await document.validate();

    throw new Error("Expected document validation to fail.");
  } catch (error) {
    expect(error).toBeInstanceOf(
      mongoose.Error.ValidationError,
    );

    if (path) {
      expect(error.errors[path]).toBeDefined();
    }
  }
};

describe("Payment model", () => {
  it("accepts a valid pending payment", async () => {
    const payment = new Payment(createValidPayment());

    await expect(payment.validate()).resolves.toBeUndefined();
  });

  it("requires an invoice", async () => {
    const payment = new Payment(
      createValidPayment({ invoice: undefined }),
    );

    await expectInvalid(payment, "invoice");
  });

  it("requires a user", async () => {
    const payment = new Payment(
      createValidPayment({ user: undefined }),
    );

    await expectInvalid(payment, "user");
  });

  it("requires an amount", async () => {
    const payment = new Payment(
      createValidPayment({ amount: undefined }),
    );

    await expectInvalid(payment, "amount");
  });

  it("requires an idempotency key", async () => {
    const payment = new Payment(
      createValidPayment({ idempotencyKey: undefined }),
    );

    await expectInvalid(payment, "idempotencyKey");
  });

  it("rejects an unsupported payment method", async () => {
    const payment = new Payment(
      createValidPayment({ method: "unsupported-method" }),
    );

    await expectInvalid(payment, "method");
  });

  it("rejects an unsupported payment status", async () => {
    const payment = new Payment(
      createValidPayment({ status: "unsupported-status" }),
    );

    await expectInvalid(payment, "status");
  });

  it("defaults status to pending", async () => {
    const payment = new Payment(createValidPayment());

    expect(payment.status).toBe(PAYMENT_STATUSES.PENDING);
  });

  it("defaults refundedAmount to zero in payment currency", async () => {
    const payment = new Payment(createValidPayment());

    expect(payment.refundedAmount.amount).toBe(0);
    expect(payment.refundedAmount.currency).toBe("USD");

    await expect(payment.validate()).resolves.toBeUndefined();
  });

  it("defaults the linked refund reference to null", () => {
    const payment = new Payment(createValidPayment());
    expect(payment.refund).toBeNull();
  });

  it("accepts a linked Refund document reference", async () => {
    const refundId = new mongoose.Types.ObjectId();
    const payment = new Payment(createValidPayment({ refund: refundId }));
    await expect(payment.validate()).resolves.toBeUndefined();
    expect(payment.refund.toString()).toBe(refundId.toString());
  });

  it("defines a unique partial index for a linked refund", () => {
    const index = Payment.schema.indexes().find(([keys]) => keys.refund === 1);
    expect(index?.[1]).toMatchObject({
      unique: true,
      partialFilterExpression: { refund: { $type: "objectId" } },
      name: "payment_refund_unique",
    });
  });

  it("rejects a refund with a different currency", async () => {
    const payment = new Payment(
      createValidPayment({
        refundedAmount: {
          amount: 1000,
          currency: "LBP",
        },
      }),
    );

    await expectInvalid(payment, "refundedAmount");
  });

  it("rejects a refunded amount greater than payment amount", async () => {
    const payment = new Payment(
      createValidPayment({
        refundedAmount: {
          amount: 12000,
          currency: "USD",
        },
      }),
    );

    await expectInvalid(payment, "refundedAmount");
  });

  it("accepts a partial refund", async () => {
    const payment = new Payment(
      createValidPayment({
        refundedAmount: {
          amount: 3000,
          currency: "USD",
        },
      }),
    );

    await expect(payment.validate()).resolves.toBeUndefined();
  });

  it("accepts a full refund", async () => {
    const payment = new Payment(
      createValidPayment({
        refundedAmount: {
          amount: 10000,
          currency: "USD",
        },
      }),
    );

    await expect(payment.validate()).resolves.toBeUndefined();
  });

  it("requires paidAt for successful payments", async () => {
    const payment = new Payment(
      createValidPayment({
        status: PAYMENT_STATUSES.SUCCEEDED,
      }),
    );

    await expectInvalid(payment, "paidAt");
  });

  it("accepts successful payments with paidAt", async () => {
    const payment = new Payment(
      createValidPayment({
        status: PAYMENT_STATUSES.SUCCEEDED,
        paidAt: new Date(),
      }),
    );

    await expect(payment.validate()).resolves.toBeUndefined();
  });

  it("requires failure information for failed payments", async () => {
    const payment = new Payment(
      createValidPayment({
        status: PAYMENT_STATUSES.FAILED,
      }),
    );

    await expectInvalid(payment, "failureCode");
  });

  it("accepts failed payments with a failure code", async () => {
    const payment = new Payment(
      createValidPayment({
        status: PAYMENT_STATUSES.FAILED,
        failureCode: "CARD_DECLINED",
      }),
    );

    await expect(payment.validate()).resolves.toBeUndefined();
  });

  it("accepts failed payments with a failure message", async () => {
    const payment = new Payment(
      createValidPayment({
        status: PAYMENT_STATUSES.FAILED,
        failureMessage: "The payment was declined.",
      }),
    );

    await expect(payment.validate()).resolves.toBeUndefined();
  });

  it("normalizes provider and idempotency key", async () => {
    const payment = new Payment(
      createValidPayment({
        provider: "  STRIPE  ",
        idempotencyKey: "  payment-test-002  ",
      }),
    );

    expect(payment.provider).toBe("stripe");
    expect(payment.idempotencyKey).toBe("payment-test-002");

    await expect(payment.validate()).resolves.toBeUndefined();
  });

it("rejects unknown fields", () => {
  expect(() => {
    new Payment({
      ...createValidPayment(),
      unknownField: "not-allowed",
    });
  }).toThrow(mongoose.Error.StrictModeError);
});

  it("rejects an excessively long idempotency key", async () => {
    const payment = new Payment(
      createValidPayment({
        idempotencyKey: "A".repeat(151),
      }),
    );

    await expectInvalid(payment, "idempotencyKey");
  });
});
