import mongoose from "mongoose";

import Wallet from "../../models/financial/wallet.model.js";
import Transaction from "../../models/financial/transaction.model.js";

import {
  CURRENCIES,
  TRANSACTION_SOURCES,
  TRANSACTION_STATUSES,
  TRANSACTION_TYPES,
  WALLET_STATUSES,
} from "../../models/financial/financial.constants.js";

import { AppError } from "../../../middlewares/errorHandling/appError.js";

const fail = (status, message, code, details) => {
  throw new AppError(status, message, code, details);
};

const ensureId = (value, field) => {
  if (!mongoose.isObjectIdOrHexString(value)) {
    fail(
      400,
      `A valid ${field} is required.`,
      `INVALID_${field.toUpperCase()}`,
    );
  }

  return value;
};

const ensureCurrency = (currency) => {
  if (
    typeof currency !== "string" ||
    !CURRENCIES.includes(currency.trim().toUpperCase())
  ) {
    fail(400, "Unsupported wallet currency.", "INVALID_CURRENCY");
  }

  return currency.trim().toUpperCase();
};

const ensureMoney = (money) => {
  if (
    !money ||
    typeof money !== "object" ||
    !Number.isSafeInteger(money.amount) ||
    money.amount <= 0
  ) {
    fail(400, "A positive safe integer amount is required.", "INVALID_AMOUNT");
  }

  return {
    amount: money.amount,
    currency: ensureCurrency(money.currency),
  };
};

const ensureSource = (source) => {
  if (!Object.values(TRANSACTION_SOURCES).includes(source)) {
    fail(400, "Invalid transaction source.", "INVALID_TRANSACTION_SOURCE");
  }

  return source;
};

const ensureIdempotencyKey = (value, operation) => {
  if (typeof value !== "string" || !value.trim() || value.trim().length > 120) {
    fail(
      400,
      "A valid idempotency key is required.",
      "INVALID_IDEMPOTENCY_KEY",
    );
  }

  return `wallet:${operation}:${value.trim()}`;
};

const ensureDescription = (description) => {
  if (description === undefined || description === null) {
    return null;
  }

  if (typeof description !== "string" || description.trim().length > 500) {
    fail(
      400,
      "Description must be a string of at most 500 characters.",
      "INVALID_DESCRIPTION",
    );
  }

  return description.trim() || null;
};

const ensurePagination = (page, limit) => {
  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 100
  ) {
    fail(
      400,
      "Page must be positive and limit must be between 1 and 100.",
      "INVALID_PAGINATION",
    );
  }
};

/**
 * Execute an operation inside a MongoDB transaction.
 *
 * If an external session is supplied, its lifecycle remains
 * entirely under the caller's responsibility.
 */
const withMongoTransaction = async (operation, externalSession = null) => {
  if (externalSession) {
    return operation(externalSession);
  }

  const session = await mongoose.startSession();

  try {
    let result;

    await session.withTransaction(async () => {
      result = await operation(session);
    });

    return result;
  } finally {
    await session.endSession();
  }
};

const getExistingTransaction = async (idempotencyKey, session) => {
  return Transaction.findOne({
    idempotencyKey,
  }).session(session);
};

/**
 * Ensure that a repeated request represents exactly the same
 * financial operation.
 */
const assertIdempotentRequest = (
  transaction,
  { userId, amount, type, source, referenceId, createdBy, description },
) => {
  const matches =
    String(transaction.user) === String(userId) &&
    transaction.type === type &&
    transaction.source === source &&
    transaction.amount.amount === amount.amount &&
    transaction.amount.currency === amount.currency &&
    String(transaction.referenceId ?? "") === String(referenceId ?? "") &&
    String(transaction.createdBy ?? "") === String(createdBy ?? "") &&
    (transaction.description ?? null) === description;

  if (!matches) {
    fail(
      409,
      "The idempotency key has already been used for a different transaction.",
      "IDEMPOTENCY_KEY_CONFLICT",
    );
  }
};

const resolveWallet = async ({
  userId,
  currency,
  session,
  createIfMissing = false,
}) => {
  let wallet = await Wallet.findOne({
    user: userId,
    currency,
  }).session(session);

  if (!wallet && createIfMissing) {
    [wallet] = await Wallet.create(
      [
        {
          user: userId,
          currency,
          balance: 0,
          heldBalance: 0,
          status: WALLET_STATUSES.ACTIVE,
        },
      ],
      { session },
    );
  }

  if (!wallet) {
    fail(404, "Wallet not found.", "WALLET_NOT_FOUND");
  }

  if (wallet.status !== WALLET_STATUSES.ACTIVE) {
    fail(409, "The wallet is not active.", "WALLET_NOT_ACTIVE");
  }

  return wallet;
};

const performBalanceOperation = async ({
  userId,
  amount,
  type,
  source,
  referenceId = null,
  idempotencyKey,
  description = null,
  createdBy = null,
  session = null,
}) => {
  const user = ensureId(userId, "user_id");
  const money = ensureMoney(amount);
  const normalizedSource = ensureSource(source);

  const reference =
    referenceId === null || referenceId === undefined
      ? null
      : ensureId(referenceId, "reference_id");

  const creator =
    createdBy === null || createdBy === undefined
      ? null
      : ensureId(createdBy, "created_by");

  const normalizedDescription = ensureDescription(description);

  const normalizedKey = ensureIdempotencyKey(idempotencyKey, type);

  return withMongoTransaction(async (activeSession) => {
    // 1. Check whether this operation has already been executed.
    const existing = await getExistingTransaction(normalizedKey, activeSession);

    if (existing) {
      assertIdempotentRequest(existing, {
        userId: user,
        amount: money,
        type,
        source: normalizedSource,
        referenceId: reference,
        createdBy: creator,
        description: normalizedDescription,
      });

      const existingWallet = await Wallet.findById(existing.wallet).session(
        activeSession,
      );

      if (
        !existingWallet ||
        String(existingWallet.user) !== String(user) ||
        existingWallet.currency !== money.currency
      ) {
        fail(
          500,
          "Existing transaction is not linked to a consistent wallet.",
          "WALLET_LEDGER_INCONSISTENT",
        );
      }

      return {
        wallet: existingWallet,
        transaction: existing,
        replayed: true,
      };
    }

    // 2. Resolve the wallet.
    const wallet = await resolveWallet({
      userId: user,
      currency: money.currency,
      session: activeSession,
      createIfMissing: type === TRANSACTION_TYPES.CREDIT,
    });

    const now = new Date();

    // 3. Build a conditional atomic balance update.
    const filter = {
      _id: wallet._id,
      status: WALLET_STATUSES.ACTIVE,
    };

    if (type === TRANSACTION_TYPES.CREDIT) {
      filter.$expr = {
        $lte: [
          {
            $add: ["$balance", money.amount],
          },
          Number.MAX_SAFE_INTEGER,
        ],
      };
    } else {
      filter.$expr = {
        $gte: [
          {
            $subtract: ["$balance", "$heldBalance"],
          },
          money.amount,
        ],
      };
    }

    // 4. Update the wallet balance.
    const updatedWallet = await Wallet.findOneAndUpdate(
      filter,
      {
        $inc: {
          balance:
            type === TRANSACTION_TYPES.CREDIT ? money.amount : -money.amount,
        },
        $set: {
          lastTransactionAt: now,
        },
      },
      {
        returnDocument: "after",
        runValidators: true,
        session: activeSession,
      },
    );

    if (!updatedWallet) {
      if (type === TRANSACTION_TYPES.DEBIT) {
        fail(
          409,
          "Insufficient available wallet balance.",
          "INSUFFICIENT_WALLET_BALANCE",
        );
      }

      fail(
        409,
        "The wallet balance would exceed the safe integer limit.",
        "WALLET_BALANCE_LIMIT_EXCEEDED",
      );
    }

    // 5. Calculate the ledger balances.
    const balanceAfter = updatedWallet.balance;

    const balanceBefore =
      type === TRANSACTION_TYPES.CREDIT
        ? balanceAfter - money.amount
        : balanceAfter + money.amount;

    if (
      !Number.isSafeInteger(balanceBefore) ||
      !Number.isSafeInteger(balanceAfter)
    ) {
      fail(
        409,
        "The resulting wallet balance is invalid.",
        "INVALID_WALLET_BALANCE",
      );
    }

    // 6. Create an immutable transaction ledger entry.
    const [transaction] = await Transaction.create(
      [
        {
          wallet: updatedWallet._id,
          user,
          type,
          source: normalizedSource,
          amount: money,
          balanceBefore: {
            amount: balanceBefore,
            currency: money.currency,
          },
          balanceAfter: {
            amount: balanceAfter,
            currency: money.currency,
          },
          status: TRANSACTION_STATUSES.COMPLETED,
          referenceId: reference,
          idempotencyKey: normalizedKey,
          description: normalizedDescription,
          createdBy: creator,
        },
      ],
      {
        session: activeSession,
      },
    );

    return {
      wallet: updatedWallet,
      transaction,
      replayed: false,
    };
  }, session);
};

/**
 * Get a wallet by its ID.
 * An optional userId enforces ownership.
 */
export const getWalletById = async ({ walletId, userId = null }) => {
  const id = ensureId(walletId, "wallet_id");

  const query = {
    _id: id,
  };

  if (userId !== null) {
    query.user = ensureId(userId, "user_id");
  }

  const wallet = await Wallet.findOne(query);

  if (!wallet) {
    fail(404, "Wallet not found.", "WALLET_NOT_FOUND");
  }

  return wallet;
};

/**
 * Get a wallet using its owner and currency.
 */
export const getWalletByUserAndCurrency = async ({ userId, currency }) => {
  const user = ensureId(userId, "user_id");
  const normalizedCurrency = ensureCurrency(currency);

  const wallet = await Wallet.findOne({
    user,
    currency: normalizedCurrency,
  });

  if (!wallet) {
    fail(404, "Wallet not found.", "WALLET_NOT_FOUND");
  }

  return wallet;
};

/**
 * Get an existing wallet or create an empty one.
 */
export const getOrCreateWallet = async ({ userId, currency }) => {
  const user = ensureId(userId, "user_id");
  const normalizedCurrency = ensureCurrency(currency);

  const existing = await Wallet.findOne({
    user,
    currency: normalizedCurrency,
  });

  if (existing) {
    return existing;
  }

  try {
    return await Wallet.create({
      user,
      currency: normalizedCurrency,
      balance: 0,
      heldBalance: 0,
      status: WALLET_STATUSES.ACTIVE,
    });
  } catch (error) {
    // Recover from a duplicate wallet creation race.
    if (error?.code !== 11000) {
      throw error;
    }

    const wallet = await Wallet.findOne({
      user,
      currency: normalizedCurrency,
    });

    if (!wallet) {
      throw error;
    }

    return wallet;
  }
};

/**
 * Credit a user's wallet and create an immutable ledger entry.
 */
export const creditWallet = async (options) => {
  return performBalanceOperation({
    ...options,
    type: TRANSACTION_TYPES.CREDIT,
  });
};

/**
 * Debit a user's wallet using its available balance.
 */
export const debitWallet = async (options) => {
  return performBalanceOperation({
    ...options,
    type: TRANSACTION_TYPES.DEBIT,
  });
};

/**
 * List wallet transactions with optional type and source filters.
 */
export const getWalletTransactions = async ({
  walletId,
  userId,
  type,
  source,
  page = 1,
  limit = 20,
}) => {
  const wallet = await getWalletById({
    walletId,
    userId,
  });

  ensurePagination(page, limit);

  const query = {
    wallet: wallet._id,
    user: wallet.user,
  };

  if (type !== undefined) {
    if (!Object.values(TRANSACTION_TYPES).includes(type)) {
      fail(400, "Invalid transaction type filter.", "INVALID_TRANSACTION_TYPE");
    }

    query.type = type;
  }

  if (source !== undefined) {
    query.source = ensureSource(source);
  }

  const [items, total] = await Promise.all([
    Transaction.find(query)
      .sort({
        createdAt: -1,
        _id: -1,
      })
      .skip((page - 1) * limit)
      .limit(limit),

    Transaction.countDocuments(query),
  ]);

  return {
    items,
    pagination: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit),
    },
  };
};
