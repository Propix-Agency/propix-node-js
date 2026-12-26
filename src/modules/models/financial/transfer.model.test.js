import { describe, expect, it } from "vitest";

import mongoose from "mongoose";

import { TRANSFER_STATUSES } from "./financial.constants.js";

import Transfer from "./transfer.model.js";

const createValidTransfer = (overrides = {}) => ({
  fromWallet: new mongoose.Types.ObjectId(),
  toWallet: new mongoose.Types.ObjectId(),

  fromUser: new mongoose.Types.ObjectId(),
  toUser: new mongoose.Types.ObjectId(),

  amount: {
    amount: 5000,
    currency: "USD",
  },

  idempotencyKey: "transfer-test-001",

  ...overrides,
});

const expectInvalid = async (document, path) => {
  try {
    await document.validate();

    throw new Error("Expected document validation to fail.");
  } catch (error) {
    expect(error).toBeInstanceOf(mongoose.Error.ValidationError);

    if (path) {
      expect(error.errors[path]).toBeDefined();
    }
  }
};

describe("Transfer model", () => {
  it("accepts a valid pending transfer", async () => {
    const transfer = new Transfer(createValidTransfer());

    await expect(transfer.validate()).resolves.toBeUndefined();
  });

  it("requires a source wallet", async () => {
    const transfer = new Transfer(
      createValidTransfer({ fromWallet: undefined }),
    );

    await expectInvalid(transfer, "fromWallet");
  });

  it("requires a destination wallet", async () => {
    const transfer = new Transfer(createValidTransfer({ toWallet: undefined }));

    await expectInvalid(transfer, "toWallet");
  });

  it("requires a source user", async () => {
    const transfer = new Transfer(createValidTransfer({ fromUser: undefined }));

    await expectInvalid(transfer, "fromUser");
  });

  it("requires a destination user", async () => {
    const transfer = new Transfer(createValidTransfer({ toUser: undefined }));

    await expectInvalid(transfer, "toUser");
  });

  it("requires an amount", async () => {
    const transfer = new Transfer(createValidTransfer({ amount: undefined }));

    await expectInvalid(transfer, "amount");
  });

  it("requires an idempotency key", async () => {
    const transfer = new Transfer(
      createValidTransfer({ idempotencyKey: undefined }),
    );

    await expectInvalid(transfer, "idempotencyKey");
  });

  it("rejects transfers between the same wallet", async () => {
    const walletId = new mongoose.Types.ObjectId();

    const transfer = new Transfer(
      createValidTransfer({
        fromWallet: walletId,
        toWallet: walletId,
      }),
    );

    await expectInvalid(transfer, "toWallet");
  });

  it("accepts transfers between different wallets", async () => {
    const transfer = new Transfer(
      createValidTransfer({
        fromWallet: new mongoose.Types.ObjectId(),
        toWallet: new mongoose.Types.ObjectId(),
      }),
    );

    await expect(transfer.validate()).resolves.toBeUndefined();
  });

  it("rejects a zero transfer amount", async () => {
    const transfer = new Transfer(
      createValidTransfer({
        amount: {
          amount: 0,
          currency: "USD",
        },
      }),
    );

    await expectInvalid(transfer, "amount");
  });

  it("rejects a negative transfer amount", async () => {
    const transfer = new Transfer(
      createValidTransfer({
        amount: {
          amount: -100,
          currency: "USD",
        },
      }),
    );

    await expectInvalid(transfer, "amount");
  });

  it("accepts a positive transfer amount", async () => {
    const transfer = new Transfer(
      createValidTransfer({
        amount: {
          amount: 100,
          currency: "USD",
        },
      }),
    );

    await expect(transfer.validate()).resolves.toBeUndefined();
  });

  it("defaults status to pending", () => {
    const transfer = new Transfer(createValidTransfer());

    expect(transfer.status).toBe(TRANSFER_STATUSES.PENDING);
  });

  it("rejects an unsupported transfer status", async () => {
    const transfer = new Transfer(
      createValidTransfer({
        status: "unsupported-status",
      }),
    );

    await expectInvalid(transfer, "status");
  });

  it("defaults transaction references to null", () => {
    const transfer = new Transfer(createValidTransfer());

    expect(transfer.debitTransaction).toBeNull();
    expect(transfer.creditTransaction).toBeNull();
  });

  it("defaults optional fields to null", () => {
    const transfer = new Transfer(createValidTransfer());

    expect(transfer.description).toBeNull();
    expect(transfer.failureReason).toBeNull();
    expect(transfer.completedAt).toBeNull();
    expect(transfer.createdBy).toBeNull();
  });

  it("rejects a completed transfer without financial transactions", async () => {
    const transfer = new Transfer(
      createValidTransfer({
        status: TRANSFER_STATUSES.COMPLETED,
        completedAt: new Date(),
      }),
    );

    await expectInvalid(transfer, "debitTransaction");
  });

  it("rejects a completed transfer without a completion date", async () => {
    const transfer = new Transfer(
      createValidTransfer({
        status: TRANSFER_STATUSES.COMPLETED,
        debitTransaction: new mongoose.Types.ObjectId(),
        creditTransaction: new mongoose.Types.ObjectId(),
      }),
    );

    await expectInvalid(transfer, "completedAt");
  });

  it("accepts a completed transfer with both transactions and completion date", async () => {
    const transfer = new Transfer(
      createValidTransfer({
        status: TRANSFER_STATUSES.COMPLETED,

        debitTransaction: new mongoose.Types.ObjectId(),
        creditTransaction: new mongoose.Types.ObjectId(),

        completedAt: new Date(),
      }),
    );

    await expect(transfer.validate()).resolves.toBeUndefined();
  });

  it("accepts a pending transfer without financial transactions", async () => {
    const transfer = new Transfer(
      createValidTransfer({
        status: TRANSFER_STATUSES.PENDING,
      }),
    );

    await expect(transfer.validate()).resolves.toBeUndefined();
  });

  it("normalizes the idempotency key", async () => {
    const transfer = new Transfer(
      createValidTransfer({
        idempotencyKey: "  transfer-test-002  ",
      }),
    );

    expect(transfer.idempotencyKey).toBe("transfer-test-002");

    await expect(transfer.validate()).resolves.toBeUndefined();
  });

  it("rejects an excessively long idempotency key", async () => {
    const transfer = new Transfer(
      createValidTransfer({
        idempotencyKey: "A".repeat(151),
      }),
    );

    await expectInvalid(transfer, "idempotencyKey");
  });

  it("rejects an excessively long description", async () => {
    const transfer = new Transfer(
      createValidTransfer({
        description: "A".repeat(501),
      }),
    );

    await expectInvalid(transfer, "description");
  });

  it("rejects an excessively long failure reason", async () => {
    const transfer = new Transfer(
      createValidTransfer({
        failureReason: "A".repeat(501),
      }),
    );

    await expectInvalid(transfer, "failureReason");
  });

  it("rejects unknown fields", () => {
    expect(() => {
      new Transfer({
        ...createValidTransfer(),
        unknownField: "not-allowed",
      });
    }).toThrow(mongoose.Error.StrictModeError);
  });

it("uses the default Mongoose version key", () => {
  expect(Transfer.schema.options.versionKey).toBe("__v");
  expect(Transfer.schema.path("__v")).toBeDefined();
});

  it("defines a unique index for the idempotency key", () => {
    const indexes = Transfer.schema.indexes();

    expect(
      indexes.some(
        ([fields, options]) =>
          fields.idempotencyKey === 1 && options.unique === true,
      ),
    ).toBe(true);
  });
});
