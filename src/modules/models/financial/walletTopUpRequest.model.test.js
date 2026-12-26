
import mongoose from "mongoose";
import { describe, expect, it } from "vitest";

import WalletTopUpRequest from "./walletTopUpRequest.model.js";

import { WALLET_TOP_UP_STATUSES } from "./financial.constants.js";

const { Types } = mongoose;

const objectId = () => new Types.ObjectId();

const validRequest = (overrides = {}) =>
  new WalletTopUpRequest({
    user: objectId(),
    amount: {
      amount: 5000,
      currency: "USD",
    },
    provider: "whish_money",
    idempotencyKey: "top-up-request-001",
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

describe("WalletTopUpRequest Model", () => {
  describe("Schema Validation", () => {
    it("accepts a valid pending request", async () => {
      const request = validRequest();

      await expect(request.validate()).resolves.toBeUndefined();
      expect(request.status).toBe(WALLET_TOP_UP_STATUSES.PENDING);
    });

    it("requires a user", async () => {
      const request = validRequest({ user: undefined });

      await expectInvalid(request, "user");
    });

    it("requires an amount", async () => {
      const request = validRequest({ amount: undefined });

      await expectInvalid(request, "amount");
    });

    it("rejects a zero amount", async () => {
      const request = validRequest({
        amount: {
          amount: 0,
          currency: "USD",
        },
      });

      await expectInvalid(request, "amount");
    });

    it("requires a provider", async () => {
      const request = validRequest({ provider: undefined });

      await expectInvalid(request, "provider");
    });

    it("normalizes the provider identifier", async () => {
      const request = validRequest({
        provider: "  WHISH_MONEY  ",
      });

      await request.validate();

      expect(request.provider).toBe("whish_money");
    });

    it("rejects an invalid provider identifier", async () => {
      const request = validRequest({
        provider: "Whish Money",
      });

      await expectInvalid(request, "provider");
    });

    it("requires an idempotency key", async () => {
      const request = validRequest({
        idempotencyKey: undefined,
      });

      await expectInvalid(request, "idempotencyKey");
    });
  });

  describe("Review Validation", () => {
    it("rejects an approved request without review data", async () => {
      const request = validRequest({
        status: WALLET_TOP_UP_STATUSES.APPROVED,
      });

      await expectInvalid(request, "reviewedBy");
      await expectInvalid(request, "reviewedAt");
      await expectInvalid(request, "transaction");
    });

    it("accepts a properly approved request", async () => {
      const request = validRequest({
        status: WALLET_TOP_UP_STATUSES.APPROVED,
        reviewedBy: objectId(),
        reviewedAt: new Date(),
        transaction: objectId(),
      });

      await expect(request.validate()).resolves.toBeUndefined();
    });

    it("rejects an approved request with a rejection reason", async () => {
      const request = validRequest({
        status: WALLET_TOP_UP_STATUSES.APPROVED,
        reviewedBy: objectId(),
        reviewedAt: new Date(),
        transaction: objectId(),
        rejectionReason: "Not applicable.",
      });

      await expectInvalid(request, "rejectionReason");
    });

    it("rejects a rejected request without a reason", async () => {
      const request = validRequest({
        status: WALLET_TOP_UP_STATUSES.REJECTED,
        reviewedBy: objectId(),
        reviewedAt: new Date(),
      });

      await expectInvalid(request, "rejectionReason");
    });

    it("accepts a properly rejected request", async () => {
      const request = validRequest({
        status: WALLET_TOP_UP_STATUSES.REJECTED,
        reviewedBy: objectId(),
        reviewedAt: new Date(),
        rejectionReason: "Transfer could not be verified.",
      });

      await expect(request.validate()).resolves.toBeUndefined();
    });

    it("rejects a rejected request with a wallet transaction", async () => {
      const request = validRequest({
        status: WALLET_TOP_UP_STATUSES.REJECTED,
        reviewedBy: objectId(),
        reviewedAt: new Date(),
        rejectionReason: "Transfer could not be verified.",
        transaction: objectId(),
      });

      await expectInvalid(request, "transaction");
    });

    it("rejects review data on a pending request", async () => {
      const request = validRequest({
        reviewedBy: objectId(),
        reviewedAt: new Date(),
      });

      await expectInvalid(request, "status");
    });
  });

  describe("Cancellation Validation", () => {
    it("rejects a cancelled request without cancellation data", async () => {
      const request = validRequest({
        status: WALLET_TOP_UP_STATUSES.CANCELLED,
      });

      await expectInvalid(request, "cancelledByUser");
    });

    it("accepts a properly cancelled request", async () => {
      const request = validRequest({
        status: WALLET_TOP_UP_STATUSES.CANCELLED,
        cancelledAt: new Date(),
        cancelledByUser: objectId(),
      });

      await expect(request.validate()).resolves.toBeUndefined();
    });

    it("rejects cancellation data on a pending request", async () => {
      const request = validRequest({
        cancelledAt: new Date(),
        cancelledByUser: objectId(),
      });

      await expectInvalid(request, "cancelledAt");
    });
  });

  describe("Schema Strictness", () => {
    it("rejects unknown fields", () => {
      expect(() =>
        validRequest({
          localFilePath: "C:/uploads/receipt.png",
        }),
      ).toThrow(mongoose.Error.StrictModeError);
    });
  });
});
