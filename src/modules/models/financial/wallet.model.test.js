
import { describe, expect, it } from "vitest";

import mongoose from "mongoose";

import {
  CURRENCIES,
  WALLET_STATUSES,
} from "./financial.constants.js";

import Wallet from "./wallet.model.js";

const createValidWallet = (overrides = {}) => ({
  user: new mongoose.Types.ObjectId(),
  currency: CURRENCIES[0],
  balance: 10000,
  heldBalance: 2000,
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

describe("Wallet model", () => {
  it("accepts a valid wallet", async () => {
    const wallet = new Wallet(createValidWallet());

    await expect(wallet.validate()).resolves.toBeUndefined();
  });

  it("requires a user", async () => {
    const wallet = new Wallet(
      createValidWallet({ user: undefined }),
    );

    await expectInvalid(wallet, "user");
  });

  it("requires a currency", async () => {
    const wallet = new Wallet(
      createValidWallet({ currency: undefined }),
    );

    await expectInvalid(wallet, "currency");
  });

  it("rejects unsupported currencies", async () => {
    const wallet = new Wallet(
      createValidWallet({ currency: "EUR" }),
    );

    await expectInvalid(wallet, "currency");
  });

  it("normalizes currency to uppercase", async () => {
    const wallet = new Wallet(
      createValidWallet({ currency: "  usd  " }),
    );

    expect(wallet.currency).toBe("USD");

    await expect(wallet.validate()).resolves.toBeUndefined();
  });

  it("defaults balance to zero", () => {
    const wallet = new Wallet({
      user: new mongoose.Types.ObjectId(),
      currency: CURRENCIES[0],
    });

    expect(wallet.balance).toBe(0);
  });

  it("defaults heldBalance to zero", () => {
    const wallet = new Wallet({
      user: new mongoose.Types.ObjectId(),
      currency: CURRENCIES[0],
    });

    expect(wallet.heldBalance).toBe(0);
  });

  it("defaults status to active", () => {
    const wallet = new Wallet({
      user: new mongoose.Types.ObjectId(),
      currency: CURRENCIES[0],
    });

    expect(wallet.status).toBe(WALLET_STATUSES.ACTIVE);
  });

  it("rejects a negative balance", async () => {
    const wallet = new Wallet(
      createValidWallet({ balance: -100 }),
    );

    await expectInvalid(wallet, "balance");
  });

  it("rejects a negative held balance", async () => {
    const wallet = new Wallet(
      createValidWallet({ heldBalance: -100 }),
    );

    await expectInvalid(wallet, "heldBalance");
  });

  it("rejects a non-integer balance", async () => {
    const wallet = new Wallet(
      createValidWallet({ balance: 100.5 }),
    );

    await expectInvalid(wallet, "balance");
  });

  it("rejects a non-integer held balance", async () => {
    const wallet = new Wallet(
      createValidWallet({ heldBalance: 10.5 }),
    );

    await expectInvalid(wallet, "heldBalance");
  });

  it("rejects an unsafe integer balance", async () => {
    const wallet = new Wallet(
      createValidWallet({
        balance: Number.MAX_SAFE_INTEGER + 1,
      }),
    );

    await expectInvalid(wallet, "balance");
  });

  it("rejects an unsafe integer held balance", async () => {
    const wallet = new Wallet(
      createValidWallet({
        heldBalance: Number.MAX_SAFE_INTEGER + 1,
      }),
    );

    await expectInvalid(wallet, "heldBalance");
  });

  it("rejects held balance greater than total balance", async () => {
    const wallet = new Wallet(
      createValidWallet({
        balance: 1000,
        heldBalance: 1500,
      }),
    );

    await expectInvalid(wallet, "heldBalance");
  });

  it("calculates available balance correctly", () => {
    const wallet = new Wallet(
      createValidWallet({
        balance: 10000,
        heldBalance: 2500,
      }),
    );

    expect(wallet.availableBalance).toBe(7500);
  });

  it("returns zero available balance when all funds are held", () => {
    const wallet = new Wallet(
      createValidWallet({
        balance: 5000,
        heldBalance: 5000,
      }),
    );

    expect(wallet.availableBalance).toBe(0);
  });

  it("returns zero available balance for an empty wallet", () => {
    const wallet = new Wallet(
      createValidWallet({
        balance: 0,
        heldBalance: 0,
      }),
    );

    expect(wallet.availableBalance).toBe(0);
  });

  it("rejects an unsupported wallet status", async () => {
    const wallet = new Wallet(
      createValidWallet({ status: "unsupported-status" }),
    );

    await expectInvalid(wallet, "status");
  });

  it("defaults lastTransactionAt to null", () => {
    const wallet = new Wallet(createValidWallet());

    expect(wallet.lastTransactionAt).toBeNull();
  });

  it("rejects unknown fields", () => {
    expect(() => {
      new Wallet({
        ...createValidWallet(),
        unknownField: "not-allowed",
      });
    }).toThrow(mongoose.Error.StrictModeError);
  });

  it("exposes availableBalance as a virtual property", () => {
    const wallet = new Wallet(
      createValidWallet({
        balance: 9000,
        heldBalance: 3000,
      }),
    );

    const object = wallet.toObject({ virtuals: true });

    expect(object.availableBalance).toBe(6000);
  });
});
