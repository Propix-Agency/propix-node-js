import { beforeEach, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";

const {
  WalletMock,
  TransactionMock,
  walletFindOne,
  walletFindById,
  walletFindOneAndUpdate,
  walletCreate,
  transactionFindOne,
  transactionFind,
  transactionCountDocuments,
  transactionCreate,
} = vi.hoisted(() => ({
  WalletMock: {
    findOne: vi.fn(),
    findById: vi.fn(),
    findOneAndUpdate: vi.fn(),
    create: vi.fn(),
  },
  TransactionMock: {
    findOne: vi.fn(),
    find: vi.fn(),
    countDocuments: vi.fn(),
    create: vi.fn(),
  },
  walletFindOne: vi.fn(),
  walletFindById: vi.fn(),
  walletFindOneAndUpdate: vi.fn(),
  walletCreate: vi.fn(),
  transactionFindOne: vi.fn(),
  transactionFind: vi.fn(),
  transactionCountDocuments: vi.fn(),
  transactionCreate: vi.fn(),
}));

vi.mock("../../models/financial/wallet.model.js", () => ({
  default: WalletMock,
}));

vi.mock("../../models/financial/transaction.model.js", () => ({
  default: TransactionMock,
}));

import {
  getWalletById,
  getWalletByUserAndCurrency,
  getOrCreateWallet,
  creditWallet,
  debitWallet,
  getWalletTransactions,
} from "./wallet.service.js";

import {
  TRANSACTION_SOURCES,
  TRANSACTION_TYPES,
  WALLET_STATUSES,
} from "../../models/financial/financial.constants.js";

const objectId = () => new mongoose.Types.ObjectId();

const createWallet = (overrides = {}) => ({
  _id: objectId(),
  user: objectId(),
  currency: "USD",
  balance: 10000,
  heldBalance: 2000,
  status: WALLET_STATUSES.ACTIVE,
  lastTransactionAt: null,
  ...overrides,
});

const createTransaction = (overrides = {}) => ({
  _id: objectId(),
  wallet: objectId(),
  user: objectId(),
  type: TRANSACTION_TYPES.CREDIT,
  source: TRANSACTION_SOURCES.PAYMENT,
  amount: { amount: 5000, currency: "USD" },
  balanceBefore: { amount: 10000, currency: "USD" },
  balanceAfter: { amount: 15000, currency: "USD" },
  referenceId: null,
  idempotencyKey: "wallet:credit:test-key",
  status: "completed",
  ...overrides,
});

const createSession = () => ({
  withTransaction: vi.fn(async (callback) => callback()),
  endSession: vi.fn().mockResolvedValue(undefined),
});

const createQuery = (result) => ({
  session: vi.fn().mockResolvedValue(result),

  then(resolve, reject) {
    return Promise.resolve(result).then(resolve, reject);
  },
});

const validBalanceOperation = (overrides = {}) => ({
  userId: objectId(),
  amount: { amount: 5000, currency: "USD" },
  source: TRANSACTION_SOURCES.PAYMENT,
  idempotencyKey: "payment-001",
  ...overrides,
});

let session;

beforeEach(() => {
  vi.clearAllMocks();

  session = createSession();

  vi.spyOn(mongoose, "startSession").mockResolvedValue(session);

  WalletMock.findOne = walletFindOne;
  WalletMock.findById = walletFindById;
  WalletMock.findOneAndUpdate = walletFindOneAndUpdate;
  WalletMock.create = walletCreate;

  TransactionMock.findOne = transactionFindOne;
  TransactionMock.find = transactionFind;
  TransactionMock.countDocuments = transactionCountDocuments;
  TransactionMock.create = transactionCreate;

  walletFindOne.mockReturnValue(createQuery(null));
  walletFindById.mockReturnValue(createQuery(null));
  transactionFindOne.mockReturnValue(createQuery(null));

  walletFindOneAndUpdate.mockResolvedValue(null);

  walletCreate.mockImplementation((documents) => {
    if (Array.isArray(documents)) {
      return Promise.resolve(
        documents.map((document) => ({
          ...document,
          _id: objectId(),
          lastTransactionAt: null,
        })),
      );
    }

    return Promise.resolve({
      ...documents,
      _id: objectId(),
      lastTransactionAt: null,
    });
  });

  transactionCreate.mockResolvedValue([createTransaction()]);
});

describe("Wallet Service", () => {
  describe("getWalletById", () => {
    it("returns a wallet by its ID", async () => {
      const wallet = createWallet();

      walletFindOne.mockReturnValue(createQuery(wallet));

      await expect(getWalletById({ walletId: wallet._id })).resolves.toBe(
        wallet,
      );

      expect(walletFindOne).toHaveBeenCalledWith({
        _id: wallet._id,
      });
    });

    it("filters by owner when userId is provided", async () => {
      const wallet = createWallet();

      walletFindOne.mockReturnValue(createQuery(wallet));

      await getWalletById({
        walletId: wallet._id,
        userId: wallet.user,
      });

      expect(walletFindOne).toHaveBeenCalledWith({
        _id: wallet._id,
        user: wallet.user,
      });
    });

    it("rejects an invalid wallet ID", async () => {
      await expect(
        getWalletById({ walletId: "invalid-id" }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_WALLET_ID",
      });
    });

    it("rejects an invalid user ID", async () => {
      await expect(
        getWalletById({
          walletId: objectId(),
          userId: "invalid-id",
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_USER_ID",
      });
    });

    it("returns not found when the wallet does not exist", async () => {
      walletFindOne.mockReturnValue(createQuery(null));

      await expect(
        getWalletById({ walletId: objectId() }),
      ).rejects.toMatchObject({
        statusCode: 404,
        code: "WALLET_NOT_FOUND",
      });
    });
  });

  describe("getWalletByUserAndCurrency", () => {
    it("returns a wallet using owner and normalized currency", async () => {
      const userId = objectId();
      const wallet = createWallet({ user: userId });

      walletFindOne.mockReturnValue(createQuery(wallet));

      await expect(
        getWalletByUserAndCurrency({
          userId,
          currency: " usd ",
        }),
      ).resolves.toBe(wallet);

      expect(walletFindOne).toHaveBeenCalledWith({
        user: userId,
        currency: "USD",
      });
    });

    it("rejects an invalid user ID", async () => {
      await expect(
        getWalletByUserAndCurrency({
          userId: "invalid",
          currency: "USD",
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_USER_ID",
      });
    });

    it("rejects an unsupported currency", async () => {
      await expect(
        getWalletByUserAndCurrency({
          userId: objectId(),
          currency: "EUR",
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_CURRENCY",
      });
    });

    it("returns not found when the wallet does not exist", async () => {
      walletFindOne.mockReturnValue(createQuery(null));

      await expect(
        getWalletByUserAndCurrency({
          userId: objectId(),
          currency: "USD",
        }),
      ).rejects.toMatchObject({
        statusCode: 404,
        code: "WALLET_NOT_FOUND",
      });
    });
  });

  describe("getOrCreateWallet", () => {
    it("returns an existing wallet without creating another one", async () => {
      const wallet = createWallet();

      walletFindOne.mockReturnValue(createQuery(wallet));

      await expect(
        getOrCreateWallet({
          userId: wallet.user,
          currency: wallet.currency,
        }),
      ).resolves.toBe(wallet);

      expect(walletCreate).not.toHaveBeenCalled();
    });

    it("creates a new empty wallet when none exists", async () => {
      const userId = objectId();
      const wallet = createWallet({
        user: userId,
        balance: 0,
        heldBalance: 0,
      });

      walletFindOne.mockReturnValue(createQuery(null));
      walletCreate.mockResolvedValue(wallet);

      await expect(
        getOrCreateWallet({
          userId,
          currency: "usd",
        }),
      ).resolves.toBe(wallet);

      expect(walletCreate).toHaveBeenCalledWith({
        user: userId,
        currency: "USD",
        balance: 0,
        heldBalance: 0,
        status: WALLET_STATUSES.ACTIVE,
      });
    });

    it("recovers from a duplicate wallet creation race", async () => {
      const userId = objectId();
      const wallet = createWallet({ user: userId });

      walletFindOne
        .mockReturnValueOnce(createQuery(null))
        .mockReturnValueOnce(createQuery(wallet));

      walletCreate.mockRejectedValue({ code: 11000 });

      await expect(
        getOrCreateWallet({
          userId,
          currency: "USD",
        }),
      ).resolves.toBe(wallet);

      expect(walletFindOne).toHaveBeenCalledTimes(2);
    });

    it("propagates non-duplicate creation errors", async () => {
      walletFindOne.mockReturnValue(createQuery(null));

      walletCreate.mockRejectedValue(new Error("Database unavailable"));

      await expect(
        getOrCreateWallet({
          userId: objectId(),
          currency: "USD",
        }),
      ).rejects.toThrow("Database unavailable");
    });
  });

  describe("creditWallet", () => {
    it("credits an existing active wallet and creates a ledger entry", async () => {
      const wallet = createWallet({
        balance: 10000,
        heldBalance: 2000,
      });

      const updatedWallet = {
        ...wallet,
        balance: 15000,
      };

      const transaction = createTransaction({
        wallet: wallet._id,
        user: wallet.user,
      });

      walletFindOne.mockReturnValue(createQuery(wallet));
      transactionFindOne.mockReturnValue(createQuery(null));
      walletFindOneAndUpdate.mockResolvedValue(updatedWallet);
      transactionCreate.mockResolvedValue([transaction]);

      const result = await creditWallet({
        userId: wallet.user,
        amount: { amount: 5000, currency: "USD" },
        source: TRANSACTION_SOURCES.PAYMENT,
        idempotencyKey: "payment-001",
      });

      expect(result.wallet).toBe(updatedWallet);
      expect(result.transaction).toBe(transaction);
      expect(result.replayed).toBe(false);

      expect(walletFindOneAndUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          _id: wallet._id,
          status: WALLET_STATUSES.ACTIVE,
          $expr: expect.any(Object),
        }),
        expect.objectContaining({
          $inc: { balance: 5000 },
        }),
        expect.objectContaining({
          returnDocument: "after",
          runValidators: true,
          session,
        }),
      );

      expect(transactionCreate).toHaveBeenCalledWith(
        [
          expect.objectContaining({
            wallet: updatedWallet._id,
            user: wallet.user,
            type: TRANSACTION_TYPES.CREDIT,
            source: TRANSACTION_SOURCES.PAYMENT,
            amount: { amount: 5000, currency: "USD" },
            balanceBefore: {
              amount: 10000,
              currency: "USD",
            },
            balanceAfter: {
              amount: 15000,
              currency: "USD",
            },
            status: "completed",
            idempotencyKey: "wallet:credit:payment-001",
          }),
        ],
        { session },
      );

      expect(session.withTransaction).toHaveBeenCalledTimes(1);
      expect(session.endSession).toHaveBeenCalledTimes(1);
    });

    it("creates a wallet automatically when crediting a new user", async () => {
      const userId = objectId();

      const wallet = createWallet({
        user: userId,
        balance: 0,
        heldBalance: 0,
      });

      walletFindOne.mockReturnValue(createQuery(null));

      walletFindOneAndUpdate.mockResolvedValue({
        ...wallet,
        balance: 5000,
      });

      await creditWallet({
        userId,
        amount: { amount: 5000, currency: "USD" },
        source: TRANSACTION_SOURCES.PAYMENT,
        idempotencyKey: "new-wallet-credit",
      });

      expect(walletCreate).toHaveBeenCalledWith(
        [
          expect.objectContaining({
            user: userId,
            currency: "USD",
            balance: 0,
            heldBalance: 0,
            status: WALLET_STATUSES.ACTIVE,
          }),
        ],
        { session },
      );
    });

    it("rejects a balance that would exceed the safe integer limit", async () => {
      const wallet = createWallet();

      walletFindOne.mockReturnValue(createQuery(wallet));
      walletFindOneAndUpdate.mockResolvedValue(null);

      await expect(
        creditWallet({
          userId: wallet.user,
          amount: { amount: 5000, currency: "USD" },
          source: TRANSACTION_SOURCES.PAYMENT,
          idempotencyKey: "overflow-credit",
        }),
      ).rejects.toMatchObject({
        statusCode: 409,
        code: "WALLET_BALANCE_LIMIT_EXCEEDED",
      });

      expect(transactionCreate).not.toHaveBeenCalled();
    });
  });

  describe("debitWallet", () => {
    it("debits the wallet using the available balance", async () => {
      const wallet = createWallet({
        balance: 10000,
        heldBalance: 3000,
      });

      const updatedWallet = {
        ...wallet,
        balance: 6000,
      };

      const transaction = createTransaction({
        wallet: wallet._id,
        user: wallet.user,
        type: TRANSACTION_TYPES.DEBIT,
        amount: { amount: 4000, currency: "USD" },
        balanceBefore: {
          amount: 10000,
          currency: "USD",
        },
        balanceAfter: {
          amount: 6000,
          currency: "USD",
        },
      });

      walletFindOne.mockReturnValue(createQuery(wallet));
      transactionFindOne.mockReturnValue(createQuery(null));
      walletFindOneAndUpdate.mockResolvedValue(updatedWallet);
      transactionCreate.mockResolvedValue([transaction]);

      const result = await debitWallet({
        userId: wallet.user,
        amount: { amount: 4000, currency: "USD" },
        source: TRANSACTION_SOURCES.PURCHASE,
        idempotencyKey: "purchase-001",
      });

      expect(result.wallet).toBe(updatedWallet);
      expect(result.transaction).toBe(transaction);
      expect(result.replayed).toBe(false);

      expect(walletFindOneAndUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          _id: wallet._id,
          status: WALLET_STATUSES.ACTIVE,
          $expr: expect.any(Object),
        }),
        expect.objectContaining({
          $inc: { balance: -4000 },
        }),
        expect.objectContaining({
          session,
          returnDocument: "after",
          runValidators: true,
        }),
      );

      expect(transactionCreate).toHaveBeenCalledWith(
        [
          expect.objectContaining({
            type: TRANSACTION_TYPES.DEBIT,
            balanceBefore: {
              amount: 10000,
              currency: "USD",
            },
            balanceAfter: {
              amount: 6000,
              currency: "USD",
            },
            idempotencyKey: "wallet:debit:purchase-001",
          }),
        ],
        { session },
      );
    });

    it("rejects a debit when available balance is insufficient", async () => {
      const wallet = createWallet({
        balance: 10000,
        heldBalance: 8000,
      });

      walletFindOne.mockReturnValue(createQuery(wallet));
      walletFindOneAndUpdate.mockResolvedValue(null);

      await expect(
        debitWallet({
          userId: wallet.user,
          amount: { amount: 3000, currency: "USD" },
          source: TRANSACTION_SOURCES.PURCHASE,
          idempotencyKey: "insufficient-debit",
        }),
      ).rejects.toMatchObject({
        statusCode: 409,
        code: "INSUFFICIENT_WALLET_BALANCE",
      });

      expect(transactionCreate).not.toHaveBeenCalled();
    });

    it("does not create a wallet when a debit is requested for a missing wallet", async () => {
      walletFindOne.mockReturnValue(createQuery(null));

      await expect(
        debitWallet({
          userId: objectId(),
          amount: { amount: 1000, currency: "USD" },
          source: TRANSACTION_SOURCES.PURCHASE,
          idempotencyKey: "missing-wallet-debit",
        }),
      ).rejects.toMatchObject({
        statusCode: 404,
        code: "WALLET_NOT_FOUND",
      });

      expect(walletCreate).not.toHaveBeenCalled();
    });
  });

  describe("Idempotency", () => {
    it("returns the original transaction when the same request is replayed", async () => {
      const wallet = createWallet();

      const transaction = createTransaction({
        wallet: wallet._id,
        user: wallet.user,
        type: TRANSACTION_TYPES.CREDIT,
        source: TRANSACTION_SOURCES.PAYMENT,
        amount: { amount: 5000, currency: "USD" },
        idempotencyKey: "wallet:credit:payment-001",
      });

      transactionFindOne.mockReturnValue(createQuery(transaction));

      walletFindById.mockReturnValue(createQuery(wallet));

      const result = await creditWallet({
        userId: wallet.user,
        amount: { amount: 5000, currency: "USD" },
        source: TRANSACTION_SOURCES.PAYMENT,
        idempotencyKey: "payment-001",
      });

      expect(result).toEqual({
        wallet,
        transaction,
        replayed: true,
      });

      expect(walletFindOneAndUpdate).not.toHaveBeenCalled();
      expect(transactionCreate).not.toHaveBeenCalled();
    });

    it("rejects reusing an idempotency key with a different amount", async () => {
      const wallet = createWallet();

      const transaction = createTransaction({
        wallet: wallet._id,
        user: wallet.user,
        amount: { amount: 5000, currency: "USD" },
      });

      transactionFindOne.mockReturnValue(createQuery(transaction));

      await expect(
        creditWallet({
          userId: transaction.user,
          amount: { amount: 7000, currency: "USD" },
          source: transaction.source,
          idempotencyKey: "payment-001",
        }),
      ).rejects.toMatchObject({
        statusCode: 409,
        code: "IDEMPOTENCY_KEY_CONFLICT",
      });
    });

    it("rejects reusing an idempotency key with a different source", async () => {
      const wallet = createWallet();

      const transaction = createTransaction({
        wallet: wallet._id,
        user: wallet.user,
        source: TRANSACTION_SOURCES.PAYMENT,
      });

      transactionFindOne.mockReturnValue(createQuery(transaction));

      await expect(
        creditWallet({
          userId: wallet.user,
          amount: { amount: 5000, currency: "USD" },
          source: TRANSACTION_SOURCES.REFUND,
          idempotencyKey: "payment-001",
        }),
      ).rejects.toMatchObject({
        statusCode: 409,
        code: "IDEMPOTENCY_KEY_CONFLICT",
      });
    });

    it("rejects an existing transaction linked to another user's wallet", async () => {
      const wallet = createWallet();
      const anotherUserId = objectId();

      const transaction = createTransaction({
        wallet: wallet._id,
        user: wallet.user,
      });

      transactionFindOne.mockReturnValue(createQuery(transaction));

      walletFindById.mockReturnValue(
        createQuery({
          ...wallet,
          user: anotherUserId,
        }),
      );

      await expect(
        creditWallet({
          userId: wallet.user,
          amount: { amount: 5000, currency: "USD" },
          source: TRANSACTION_SOURCES.PAYMENT,
          idempotencyKey: "payment-001",
        }),
      ).rejects.toMatchObject({
        statusCode: 500,
        code: "WALLET_LEDGER_INCONSISTENT",
      });
    });
  });

  describe("Validation", () => {
    it("rejects an invalid user ID", async () => {
      await expect(
        creditWallet({
          ...validBalanceOperation({
            userId: "invalid",
          }),
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_USER_ID",
      });
    });

    it("rejects zero or negative amounts", async () => {
      await expect(
        creditWallet({
          ...validBalanceOperation({
            amount: { amount: 0, currency: "USD" },
          }),
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_AMOUNT",
      });
    });

    it("rejects fractional amounts", async () => {
      await expect(
        creditWallet({
          ...validBalanceOperation({
            amount: { amount: 10.5, currency: "USD" },
          }),
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_AMOUNT",
      });
    });

    it("rejects unsupported currencies", async () => {
      await expect(
        creditWallet({
          ...validBalanceOperation({
            amount: { amount: 1000, currency: "EUR" },
          }),
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_CURRENCY",
      });
    });

    it("rejects invalid transaction sources", async () => {
      await expect(
        creditWallet({
          ...validBalanceOperation({
            source: "invalid-source",
          }),
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_TRANSACTION_SOURCE",
      });
    });

    it("rejects a missing idempotency key", async () => {
      await expect(
        creditWallet({
          ...validBalanceOperation({
            idempotencyKey: undefined,
          }),
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_IDEMPOTENCY_KEY",
      });
    });

    it("rejects an excessively long idempotency key", async () => {
      await expect(
        creditWallet({
          ...validBalanceOperation({
            idempotencyKey: "A".repeat(121),
          }),
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_IDEMPOTENCY_KEY",
      });
    });

    it("rejects invalid reference IDs", async () => {
      await expect(
        creditWallet({
          ...validBalanceOperation({
            referenceId: "invalid-reference",
          }),
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_REFERENCE_ID",
      });
    });

    it("rejects invalid createdBy IDs", async () => {
      await expect(
        creditWallet({
          ...validBalanceOperation({
            createdBy: "invalid-creator",
          }),
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_CREATED_BY",
      });
    });

    it("rejects descriptions longer than 500 characters", async () => {
      await expect(
        creditWallet({
          ...validBalanceOperation({
            description: "A".repeat(501),
          }),
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_DESCRIPTION",
      });
    });
  });

  describe("getWalletTransactions", () => {
    it("returns paginated wallet transactions", async () => {
      const wallet = createWallet();
      const items = [createTransaction()];

      const chain = {
        sort: vi.fn().mockReturnThis(),
        skip: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue(items),
      };

      walletFindOne.mockReturnValue(createQuery(wallet));

      transactionFind.mockReturnValue(chain);
      transactionCountDocuments.mockResolvedValue(1);

      const result = await getWalletTransactions({
        walletId: wallet._id,
        userId: wallet.user,
        page: 1,
        limit: 20,
      });

      expect(result).toEqual({
        items,
        pagination: {
          page: 1,
          limit: 20,
          total: 1,
          pages: 1,
        },
      });

      expect(transactionFind).toHaveBeenCalledWith({
        wallet: wallet._id,
        user: wallet.user,
      });

      expect(chain.sort).toHaveBeenCalledWith({
        createdAt: -1,
        _id: -1,
      });

      expect(chain.skip).toHaveBeenCalledWith(0);
      expect(chain.limit).toHaveBeenCalledWith(20);
    });

    it("filters transactions by type and source", async () => {
      const wallet = createWallet();

      const chain = {
        sort: vi.fn().mockReturnThis(),
        skip: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue([]),
      };

      walletFindOne.mockReturnValue(createQuery(wallet));

      transactionFind.mockReturnValue(chain);
      transactionCountDocuments.mockResolvedValue(0);

      await getWalletTransactions({
        walletId: wallet._id,
        userId: wallet.user,
        type: TRANSACTION_TYPES.DEBIT,
        source: TRANSACTION_SOURCES.PURCHASE,
      });

      expect(transactionFind).toHaveBeenCalledWith({
        wallet: wallet._id,
        user: wallet.user,
        type: TRANSACTION_TYPES.DEBIT,
        source: TRANSACTION_SOURCES.PURCHASE,
      });
    });

    it("rejects an invalid transaction type filter", async () => {
      const wallet = createWallet();

      walletFindOne.mockReturnValue(createQuery(wallet));

      await expect(
        getWalletTransactions({
          walletId: wallet._id,
          type: "invalid-type",
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_TRANSACTION_TYPE",
      });
    });

    it("rejects an invalid source filter", async () => {
      const wallet = createWallet();

      walletFindOne.mockReturnValue(createQuery(wallet));

      await expect(
        getWalletTransactions({
          walletId: wallet._id,
          source: "invalid-source",
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_TRANSACTION_SOURCE",
      });
    });

    it("rejects an invalid page number", async () => {
      const wallet = createWallet();

      walletFindOne.mockReturnValue(createQuery(wallet));

      await expect(
        getWalletTransactions({
          walletId: wallet._id,
          page: 0,
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_PAGINATION",
      });
    });

    it("rejects a limit greater than 100", async () => {
      const wallet = createWallet();

      walletFindOne.mockReturnValue(createQuery(wallet));

      await expect(
        getWalletTransactions({
          walletId: wallet._id,
          limit: 101,
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_PAGINATION",
      });
    });
  });

  describe("External Session", () => {
    it("uses an external session without creating or ending its lifecycle", async () => {
      const wallet = createWallet();

      const externalSession = {
        withTransaction: vi.fn(),
        endSession: vi.fn(),
      };

      walletFindOne.mockReturnValue(createQuery(wallet));

      walletFindOneAndUpdate.mockResolvedValue({
        ...wallet,
        balance: 15000,
      });

      transactionCreate.mockResolvedValue([
        createTransaction({
          wallet: wallet._id,
          user: wallet.user,
        }),
      ]);

      await creditWallet({
        userId: wallet.user,
        amount: { amount: 5000, currency: "USD" },
        source: TRANSACTION_SOURCES.PAYMENT,
        idempotencyKey: "external-session-credit",
        session: externalSession,
      });

      expect(mongoose.startSession).not.toHaveBeenCalled();

      expect(externalSession.withTransaction).not.toHaveBeenCalled();
      expect(externalSession.endSession).not.toHaveBeenCalled();

      expect(walletFindOneAndUpdate).toHaveBeenCalledWith(
        expect.any(Object),
        expect.any(Object),
        expect.objectContaining({
          session: externalSession,
        }),
      );

      expect(transactionCreate).toHaveBeenCalledWith(expect.any(Array), {
        session: externalSession,
      });
    });
  });

  describe("Inactive Wallet", () => {
  it("rejects crediting a frozen wallet", async () => {
    const wallet = createWallet({
      status: "frozen",
    });

    walletFindOne.mockReturnValue(createQuery(wallet));

    await expect(
      creditWallet({
        userId: wallet.user,
        amount: { amount: 5000, currency: "USD" },
        source: TRANSACTION_SOURCES.PAYMENT,
        idempotencyKey: "frozen-wallet-credit",
      }),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: "WALLET_NOT_ACTIVE",
    });

    expect(walletFindOneAndUpdate).not.toHaveBeenCalled();
    expect(transactionCreate).not.toHaveBeenCalled();
  });

  it("rejects debiting a closed wallet", async () => {
    const wallet = createWallet({
      status: "closed",
    });

    walletFindOne.mockReturnValue(createQuery(wallet));

    await expect(
      debitWallet({
        userId: wallet.user,
        amount: { amount: 5000, currency: "USD" },
        source: TRANSACTION_SOURCES.PURCHASE,
        idempotencyKey: "closed-wallet-debit",
      }),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: "WALLET_NOT_ACTIVE",
    });

    expect(walletFindOneAndUpdate).not.toHaveBeenCalled();
    expect(transactionCreate).not.toHaveBeenCalled();
  });
});

it("does not create a transaction when wallet balance update fails", async () => {
  const wallet = createWallet({
    balance: 10000,
    heldBalance: 2000,
  });

  walletFindOne.mockReturnValue(createQuery(wallet));
  walletFindOneAndUpdate.mockResolvedValue(null);

  await expect(
    debitWallet({
      userId: wallet.user,
      amount: { amount: 10000, currency: "USD" },
      source: TRANSACTION_SOURCES.PURCHASE,
      idempotencyKey: "failed-wallet-debit",
    }),
  ).rejects.toMatchObject({
    statusCode: 409,
    code: "INSUFFICIENT_WALLET_BALANCE",
  });

  expect(transactionCreate).not.toHaveBeenCalled();
});
});
