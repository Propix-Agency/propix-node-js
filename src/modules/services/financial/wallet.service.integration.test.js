
import dns from "node:dns";
import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import {
  afterAll,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import User from "../../models/personas/users/user/user.model.js";
import Wallet from "../../models/financial/wallet.model.js";
import Transaction from "../../models/financial/transaction.model.js";

import {
  TRANSACTION_SOURCES,
  TRANSACTION_TYPES,
  WALLET_STATUSES,
} from "../../models/financial/financial.constants.js";

import {
  connectTestDatabase,
  disconnectTestDatabase,
} from "../../../tests/setup/testDatabase.js";

import {
  getOrCreateWallet,
  getWalletByUserAndCurrency,
  getWalletTransactions,
  creditWallet,
  debitWallet,
} from "./wallet.service.js";

describe("Wallet Service — Database Integration", () => {
  const createdUserIds = [];

  const createUser = async (displayName = "Wallet Integration User") => {
    const user = await User.create({
      display_name: `${displayName} ${randomUUID().slice(0, 8)}`,
    });

    createdUserIds.push(user._id);

    return user;
  };

  const createIdempotencyKey = () => randomUUID();

  beforeAll(async () => {
    dns.setServers(["1.1.1.1", "8.8.8.8"]);

    await connectTestDatabase();

    await User.init();
    await Wallet.init();
    await Transaction.init();
  });

  afterAll(async () => {
    try {
      if (createdUserIds.length > 0) {
        // Transaction is an immutable ledger.
        // Use native collection cleanup only for test records.
        await Transaction.collection.deleteMany({
          user: { $in: createdUserIds },
        });

        await Wallet.collection.deleteMany({
          user: { $in: createdUserIds },
        });

        await User.deleteMany({
          _id: { $in: createdUserIds },
        });
      }
    } finally {
      await disconnectTestDatabase();
    }
  });

  describe("Wallet Creation", () => {
    it("creates one wallet per user and currency", async () => {
      const user = await createUser();

      const firstWallet = await getOrCreateWallet({
        userId: user._id,
        currency: "USD",
      });

      const secondWallet = await getOrCreateWallet({
        userId: user._id,
        currency: "USD",
      });

      expect(firstWallet._id.toString()).toBe(
        secondWallet._id.toString(),
      );

      expect(firstWallet.user.toString()).toBe(
        user._id.toString(),
      );

      expect(firstWallet.currency).toBe("USD");

      expect(firstWallet.balance).toBe(0);
      expect(firstWallet.heldBalance).toBe(0);

      expect(
        await Wallet.countDocuments({
          user: user._id,
          currency: "USD",
        }),
      ).toBe(1);
    });

    it("keeps wallets isolated by currency", async () => {
      const user = await createUser();

      const usdWallet = await getOrCreateWallet({
        userId: user._id,
        currency: "USD",
      });

      const lbpWallet = await getOrCreateWallet({
        userId: user._id,
        currency: "LBP",
      });

      expect(usdWallet._id.toString()).not.toBe(
        lbpWallet._id.toString(),
      );

      expect(usdWallet.currency).toBe("USD");
      expect(lbpWallet.currency).toBe("LBP");

      expect(
        await Wallet.countDocuments({
          user: user._id,
        }),
      ).toBe(2);

      await expect(
        getWalletByUserAndCurrency({
          userId: user._id,
          currency: "USD",
        }),
      ).resolves.toMatchObject({
        currency: "USD",
      });

      await expect(
        getWalletByUserAndCurrency({
          userId: user._id,
          currency: "LBP",
        }),
      ).resolves.toMatchObject({
        currency: "LBP",
      });
    });

    it("handles concurrent creation requests for the same wallet", async () => {
      const user = await createUser();

      const results = await Promise.all(
        Array.from({ length: 5 }, () =>
          getOrCreateWallet({
            userId: user._id,
            currency: "USD",
          }),
        ),
      );

      const walletIds = new Set(
        results.map((wallet) => wallet._id.toString()),
      );

      expect(walletIds.size).toBe(1);

      expect(
        await Wallet.countDocuments({
          user: user._id,
          currency: "USD",
        }),
      ).toBe(1);
    });
  });

  describe("Credit Operations", () => {
    it("credits a wallet and persists the ledger transaction", async () => {
      const user = await createUser();

      const wallet = await getOrCreateWallet({
        userId: user._id,
        currency: "USD",
      });

      const result = await creditWallet({
        userId: user._id,
        amount: {
          amount: 10000,
          currency: "USD",
        },
        source: TRANSACTION_SOURCES.PAYMENT,
        idempotencyKey: createIdempotencyKey(),
        description: "Integration test credit",
      });

      const persistedWallet = await Wallet.findById(wallet._id);

      const persistedTransaction = await Transaction.findById(
        result.transaction._id,
      );

      expect(result.replayed).toBe(false);

      expect(persistedWallet.balance).toBe(10000);

      expect(persistedTransaction).not.toBeNull();

      expect(persistedTransaction).toMatchObject({
        user: user._id,
        wallet: wallet._id,
        type: TRANSACTION_TYPES.CREDIT,
        source: TRANSACTION_SOURCES.PAYMENT,
        status: "completed",
        amount: {
          amount: 10000,
          currency: "USD",
        },
        balanceBefore: {
          amount: 0,
          currency: "USD",
        },
        balanceAfter: {
          amount: 10000,
          currency: "USD",
        },
      });
    });

    it("creates a wallet automatically when crediting a new user", async () => {
      const user = await createUser();

      const result = await creditWallet({
        userId: user._id,
        amount: {
          amount: 5000,
          currency: "USD",
        },
        source: TRANSACTION_SOURCES.PAYMENT,
        idempotencyKey: createIdempotencyKey(),
      });

      const wallet = await Wallet.findOne({
        user: user._id,
        currency: "USD",
      });

      expect(wallet).not.toBeNull();
      expect(wallet.balance).toBe(5000);

      expect(result.transaction.wallet.toString()).toBe(
        wallet._id.toString(),
      );
    });
  });

  describe("Debit Operations", () => {
    it("debits only the available balance and persists the ledger", async () => {
      const user = await createUser();

      const wallet = await Wallet.create({
        user: user._id,
        currency: "USD",
        balance: 10000,
        heldBalance: 3000,
        status: WALLET_STATUSES.ACTIVE,
      });

      const result = await debitWallet({
        userId: user._id,
        amount: {
          amount: 7000,
          currency: "USD",
        },
        source: TRANSACTION_SOURCES.PURCHASE,
        idempotencyKey: createIdempotencyKey(),
      });

      const persistedWallet = await Wallet.findById(wallet._id);

      const persistedTransaction = await Transaction.findById(
        result.transaction._id,
      );

      expect(persistedWallet.balance).toBe(3000);

      expect(persistedWallet.heldBalance).toBe(3000);

      expect(persistedTransaction.type).toBe(
        TRANSACTION_TYPES.DEBIT,
      );

      expect(persistedTransaction.balanceBefore.amount).toBe(
        10000,
      );

      expect(persistedTransaction.balanceAfter.amount).toBe(
        3000,
      );
    });

    it("rejects a debit exceeding the available balance", async () => {
      const user = await createUser();

      const wallet = await Wallet.create({
        user: user._id,
        currency: "USD",
        balance: 10000,
        heldBalance: 8000,
        status: WALLET_STATUSES.ACTIVE,
      });

      await expect(
        debitWallet({
          userId: user._id,
          amount: {
            amount: 3000,
            currency: "USD",
          },
          source: TRANSACTION_SOURCES.PURCHASE,
          idempotencyKey: createIdempotencyKey(),
        }),
      ).rejects.toMatchObject({
        statusCode: 409,
        code: "INSUFFICIENT_WALLET_BALANCE",
      });

      const persistedWallet = await Wallet.findById(wallet._id);

      expect(persistedWallet.balance).toBe(10000);

      expect(
        await Transaction.countDocuments({
          user: user._id,
        }),
      ).toBe(0);
    });
  });

  describe("Idempotency", () => {
    it("does not credit the wallet twice when a request is replayed", async () => {
      const user = await createUser();

      const idempotencyKey = createIdempotencyKey();

      const options = {
        userId: user._id,
        amount: {
          amount: 5000,
          currency: "USD",
        },
        source: TRANSACTION_SOURCES.PAYMENT,
        idempotencyKey,
      };

      const firstResult = await creditWallet(options);

      const secondResult = await creditWallet(options);

      const wallet = await Wallet.findOne({
        user: user._id,
        currency: "USD",
      });

      const transactions = await Transaction.find({
        user: user._id,
      });

      expect(firstResult.replayed).toBe(false);

      expect(secondResult.replayed).toBe(true);

      expect(secondResult.transaction._id.toString()).toBe(
        firstResult.transaction._id.toString(),
      );

      expect(wallet.balance).toBe(5000);

      expect(transactions).toHaveLength(1);
    });

    it("rejects reusing an idempotency key with a different amount", async () => {
      const user = await createUser();

      const idempotencyKey = createIdempotencyKey();

      await creditWallet({
        userId: user._id,
        amount: {
          amount: 5000,
          currency: "USD",
        },
        source: TRANSACTION_SOURCES.PAYMENT,
        idempotencyKey,
      });

      await expect(
        creditWallet({
          userId: user._id,
          amount: {
            amount: 7000,
            currency: "USD",
          },
          source: TRANSACTION_SOURCES.PAYMENT,
          idempotencyKey,
        }),
      ).rejects.toMatchObject({
        statusCode: 409,
        code: "IDEMPOTENCY_KEY_CONFLICT",
      });

      const wallet = await Wallet.findOne({
        user: user._id,
        currency: "USD",
      });

      expect(wallet.balance).toBe(5000);
    });
  });

  describe("Transaction Atomicity", () => {
    it("rolls back the wallet update if ledger creation fails", async () => {
      const user = await createUser();

      const wallet = await Wallet.create({
        user: user._id,
        currency: "USD",
        balance: 10000,
        heldBalance: 0,
        status: WALLET_STATUSES.ACTIVE,
      });

      const transactionCountBefore =
        await Transaction.countDocuments({
          user: user._id,
        });

      const createSpy = vi
        .spyOn(Transaction, "create")
        .mockRejectedValueOnce(
          new Error("Simulated ledger creation failure"),
        );

      try {
        await expect(
          debitWallet({
            userId: user._id,
            amount: {
              amount: 4000,
              currency: "USD",
            },
            source: TRANSACTION_SOURCES.PURCHASE,
            idempotencyKey: createIdempotencyKey(),
          }),
        ).rejects.toThrow("Simulated ledger creation failure");
      } finally {
        createSpy.mockRestore();
      }

      const persistedWallet = await Wallet.findById(wallet._id);

      const transactionCountAfter =
        await Transaction.countDocuments({
          user: user._id,
        });

      expect(persistedWallet.balance).toBe(10000);

      expect(transactionCountAfter).toBe(
        transactionCountBefore,
      );
    });
  });

  describe("Concurrent Operations", () => {
    it("prevents concurrent debits from exceeding the available balance", async () => {
      const user = await createUser();

      const wallet = await Wallet.create({
        user: user._id,
        currency: "USD",
        balance: 10000,
        heldBalance: 0,
        status: WALLET_STATUSES.ACTIVE,
      });

      const debitOptions = () => ({
        userId: user._id,
        amount: {
          amount: 7000,
          currency: "USD",
        },
        source: TRANSACTION_SOURCES.PURCHASE,
        idempotencyKey: createIdempotencyKey(),
      });

      const results = await Promise.allSettled([
        debitWallet(debitOptions()),
        debitWallet(debitOptions()),
      ]);

      const successfulDebits = results.filter(
        (result) => result.status === "fulfilled",
      );

      const failedDebits = results.filter(
        (result) => result.status === "rejected",
      );

      const persistedWallet = await Wallet.findById(wallet._id);

      const transactions = await Transaction.find({
        user: user._id,
        type: TRANSACTION_TYPES.DEBIT,
      });

      expect(successfulDebits).toHaveLength(1);

      expect(failedDebits).toHaveLength(1);

      expect(persistedWallet.balance).toBe(3000);

      expect(persistedWallet.balance).toBeGreaterThanOrEqual(
        persistedWallet.heldBalance,
      );

      expect(transactions).toHaveLength(1);
    });

    it("handles concurrent first-time credits without duplicating the wallet", async () => {
      const user = await createUser();

      const creditOptions = () => ({
        userId: user._id,
        amount: {
          amount: 5000,
          currency: "USD",
        },
        source: TRANSACTION_SOURCES.PAYMENT,
        idempotencyKey: createIdempotencyKey(),
      });

      const results = await Promise.allSettled([
        creditWallet(creditOptions()),
        creditWallet(creditOptions()),
      ]);

      const successfulCredits = results.filter(
        (result) => result.status === "fulfilled",
      );

      const failedCredits = results.filter(
        (result) => result.status === "rejected",
      );

      const wallet = await Wallet.findOne({
        user: user._id,
        currency: "USD",
      });

      const transactions = await Transaction.find({
        user: user._id,
        type: TRANSACTION_TYPES.CREDIT,
      });

      expect(successfulCredits).toHaveLength(2);
      expect(failedCredits).toHaveLength(0);

      expect(wallet).not.toBeNull();
      expect(wallet.balance).toBe(10000);

      expect(transactions).toHaveLength(2);
    });
  });

  describe("External Session", () => {
    it("participates in an external transaction and commits correctly", async () => {
      const user = await createUser();

      const wallet = await Wallet.create({
        user: user._id,
        currency: "USD",
        balance: 10000,
        heldBalance: 0,
        status: WALLET_STATUSES.ACTIVE,
      });

      const session = await mongoose.startSession();

      try {
        await session.withTransaction(async () => {
          await creditWallet({
            userId: user._id,
            amount: {
              amount: 5000,
              currency: "USD",
            },
            source: TRANSACTION_SOURCES.PAYMENT,
            idempotencyKey: createIdempotencyKey(),
            session,
          });
        });

        const persistedWallet = await Wallet.findById(
          wallet._id,
        );

        const transaction = await Transaction.findOne({
          user: user._id,
          type: TRANSACTION_TYPES.CREDIT,
        });

        expect(persistedWallet.balance).toBe(15000);

        expect(transaction).not.toBeNull();

        expect(transaction.amount.amount).toBe(5000);
      } finally {
        await session.endSession();
      }
    });
  });

  describe("Transaction History", () => {
    it("returns persisted wallet transactions with pagination", async () => {
      const user = await createUser();

      const wallet = await Wallet.create({
        user: user._id,
        currency: "USD",
        balance: 0,
        heldBalance: 0,
        status: WALLET_STATUSES.ACTIVE,
      });

      await creditWallet({
        userId: user._id,
        amount: {
          amount: 5000,
          currency: "USD",
        },
        source: TRANSACTION_SOURCES.PAYMENT,
        idempotencyKey: createIdempotencyKey(),
      });

      await creditWallet({
        userId: user._id,
        amount: {
          amount: 3000,
          currency: "USD",
        },
        source: TRANSACTION_SOURCES.PAYMENT,
        idempotencyKey: createIdempotencyKey(),
      });

      const result = await getWalletTransactions({
        walletId: wallet._id,
        userId: user._id,
        page: 1,
        limit: 1,
      });

      expect(result.items).toHaveLength(1);

      expect(result.pagination).toEqual({
        page: 1,
        limit: 1,
        total: 2,
        pages: 2,
      });

      expect(
        result.items[0].wallet.toString(),
      ).toBe(wallet._id.toString());
    });
  });
});
