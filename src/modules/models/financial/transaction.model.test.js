
import { describe, expect, it } from "vitest";

import mongoose from "mongoose";

import {
  TRANSACTION_SOURCES,
  TRANSACTION_STATUSES,
  TRANSACTION_TYPES,
} from "./financial.constants.js";

import Transaction from "./transaction.model.js";

const createValidTransaction = (overrides = {}) => ({
  wallet: new mongoose.Types.ObjectId(),
  user: new mongoose.Types.ObjectId(),

  type: TRANSACTION_TYPES.CREDIT,
  source: Object.values(TRANSACTION_SOURCES)[0],

  amount: {
    amount: 5000,
    currency: "USD",
  },

  balanceBefore: {
    amount: 10000,
    currency: "USD",
  },

  balanceAfter: {
    amount: 15000,
    currency: "USD",
  },

  idempotencyKey: "transaction-test-001",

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

describe("Transaction model", () => {
  it("accepts a valid credit transaction", async () => {
    const transaction = new Transaction(
      createValidTransaction(),
    );

    await expect(
      transaction.validate(),
    ).resolves.toBeUndefined();
  });

  it("requires a wallet", async () => {
    const transaction = new Transaction(
      createValidTransaction({ wallet: undefined }),
    );

    await expectInvalid(transaction, "wallet");
  });

  it("requires a user", async () => {
    const transaction = new Transaction(
      createValidTransaction({ user: undefined }),
    );

    await expectInvalid(transaction, "user");
  });

  it("requires a transaction type", async () => {
    const transaction = new Transaction(
      createValidTransaction({ type: undefined }),
    );

    await expectInvalid(transaction, "type");
  });

  it("requires a transaction source", async () => {
    const transaction = new Transaction(
      createValidTransaction({ source: undefined }),
    );

    await expectInvalid(transaction, "source");
  });

  it("requires an amount", async () => {
    const transaction = new Transaction(
      createValidTransaction({ amount: undefined }),
    );

    await expectInvalid(transaction, "amount");
  });

  it("requires balanceBefore", async () => {
    const transaction = new Transaction(
      createValidTransaction({ balanceBefore: undefined }),
    );

    await expectInvalid(transaction, "balanceBefore");
  });

  it("requires balanceAfter", async () => {
    const transaction = new Transaction(
      createValidTransaction({ balanceAfter: undefined }),
    );

    await expectInvalid(transaction, "balanceAfter");
  });

  it("requires an idempotency key", async () => {
    const transaction = new Transaction(
      createValidTransaction({ idempotencyKey: undefined }),
    );

    await expectInvalid(transaction, "idempotencyKey");
  });

  it("rejects an unsupported transaction type", async () => {
    const transaction = new Transaction(
      createValidTransaction({ type: "unsupported-type" }),
    );

    await expectInvalid(transaction, "type");
  });

  it("rejects an unsupported transaction source", async () => {
    const transaction = new Transaction(
      createValidTransaction({ source: "unsupported-source" }),
    );

    await expectInvalid(transaction, "source");
  });

  it("defaults status to completed", () => {
    const transaction = new Transaction(
      createValidTransaction(),
    );

    expect(transaction.status).toBe(
      TRANSACTION_STATUSES.COMPLETED,
    );
  });

  it("rejects an unsupported transaction status", async () => {
    const transaction = new Transaction(
      createValidTransaction({ status: "unsupported-status" }),
    );

    await expectInvalid(transaction, "status");
  });

  it("accepts a valid debit transaction", async () => {
    const transaction = new Transaction(
      createValidTransaction({
        type: TRANSACTION_TYPES.DEBIT,

        amount: {
          amount: 3000,
          currency: "USD",
        },

        balanceBefore: {
          amount: 10000,
          currency: "USD",
        },

        balanceAfter: {
          amount: 7000,
          currency: "USD",
        },
      }),
    );

    await expect(
      transaction.validate(),
    ).resolves.toBeUndefined();
  });

  it("rejects an inconsistent credit balance", async () => {
    const transaction = new Transaction(
      createValidTransaction({
        balanceAfter: {
          amount: 12000,
          currency: "USD",
        },
      }),
    );

    await expectInvalid(transaction, "balanceAfter");
  });

  it("rejects an inconsistent debit balance", async () => {
    const transaction = new Transaction(
      createValidTransaction({
        type: TRANSACTION_TYPES.DEBIT,

        balanceBefore: {
          amount: 10000,
          currency: "USD",
        },

        amount: {
          amount: 3000,
          currency: "USD",
        },

        balanceAfter: {
          amount: 8000,
          currency: "USD",
        },
      }),
    );

    await expectInvalid(transaction, "balanceAfter");
  });

  it("rejects a debit that produces a negative balance", async () => {
    const transaction = new Transaction(
      createValidTransaction({
        type: TRANSACTION_TYPES.DEBIT,

        amount: {
          amount: 12000,
          currency: "USD",
        },

        balanceBefore: {
          amount: 10000,
          currency: "USD",
        },

        balanceAfter: {
          amount: -2000,
          currency: "USD",
        },
      }),
    );

    await expectInvalid(transaction, "balanceAfter");
  });

  it("rejects different currencies in transaction balances", async () => {
    const transaction = new Transaction(
      createValidTransaction({
        balanceAfter: {
          amount: 15000,
          currency: "LBP",
        },
      }),
    );

    await expectInvalid(transaction, "balanceAfter");
  });

  it("accepts a valid reversal with an original transaction reference", async () => {
    const transaction = new Transaction(
      createValidTransaction({
        type: TRANSACTION_TYPES.REVERSAL,

        reversedTransaction: new mongoose.Types.ObjectId(),

        amount: {
          amount: 5000,
          currency: "USD",
        },

        balanceBefore: {
          amount: 10000,
          currency: "USD",
        },

        balanceAfter: {
          amount: 10000,
          currency: "USD",
        },
      }),
    );

    await expect(
      transaction.validate(),
    ).resolves.toBeUndefined();
  });

  it("requires an original transaction reference for reversals", async () => {
    const transaction = new Transaction(
      createValidTransaction({
        type: TRANSACTION_TYPES.REVERSAL,
      }),
    );

    await expectInvalid(
      transaction,
      "reversedTransaction",
    );
  });

  it("normalizes the idempotency key", async () => {
    const transaction = new Transaction(
      createValidTransaction({
        idempotencyKey: "  transaction-test-002  ",
      }),
    );

    expect(transaction.idempotencyKey).toBe(
      "transaction-test-002",
    );

    await expect(
      transaction.validate(),
    ).resolves.toBeUndefined();
  });

  it("rejects an excessively long idempotency key", async () => {
    const transaction = new Transaction(
      createValidTransaction({
        idempotencyKey: "A".repeat(151),
      }),
    );

    await expectInvalid(transaction, "idempotencyKey");
  });

  it("rejects unknown fields", () => {
    expect(() => {
      new Transaction({
        ...createValidTransaction(),
        unknownField: "not-allowed",
      });
    }).toThrow(mongoose.Error.StrictModeError);
  });

  it("rejects saving an existing transaction", async () => {
    const transaction = new Transaction(
      createValidTransaction(),
    );

    transaction.isNew = false;

    await expect(
      transaction.save(),
    ).rejects.toThrow(
      "Financial transactions cannot be modified.",
    );
  });

  it("rejects updateOne operations", async () => {
    await expect(
      Transaction.updateOne(
        { _id: new mongoose.Types.ObjectId() },
        { $set: { description: "Modified" } },
      ),
    ).rejects.toThrow(
      "Financial transactions cannot be updated or deleted.",
    );
  });

  it("rejects updateMany operations", async () => {
    await expect(
      Transaction.updateMany(
        {},
        { $set: { description: "Modified" } },
      ),
    ).rejects.toThrow(
      "Financial transactions cannot be updated or deleted.",
    );
  });

  it("rejects findOneAndUpdate operations", async () => {
    await expect(
      Transaction.findOneAndUpdate(
        { _id: new mongoose.Types.ObjectId() },
        { $set: { description: "Modified" } },
      ),
    ).rejects.toThrow(
      "Financial transactions cannot be updated or deleted.",
    );
  });

  it("rejects deleteOne operations", async () => {
    await expect(
      Transaction.deleteOne({
        _id: new mongoose.Types.ObjectId(),
      }),
    ).rejects.toThrow(
      "Financial transactions cannot be updated or deleted.",
    );
  });

  it("rejects deleteMany operations", async () => {
    await expect(
      Transaction.deleteMany({}),
    ).rejects.toThrow(
      "Financial transactions cannot be updated or deleted.",
    );
  });

  it("rejects findOneAndDelete operations", async () => {
    await expect(
      Transaction.findOneAndDelete({
        _id: new mongoose.Types.ObjectId(),
      }),
    ).rejects.toThrow(
      "Financial transactions cannot be updated or deleted.",
    );
  });
});
