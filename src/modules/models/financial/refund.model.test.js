import { describe, expect, it } from "vitest";
import mongoose from "mongoose";

import {
  REFUND_DECISIONS,
  REFUND_EXECUTION_STATUSES,
  REFUND_INITIATION_TYPES,
  REFUND_STATUSES,
} from "./financial.constants.js";
import Refund from "./refund.model.js";

const objectId = () => new mongoose.Types.ObjectId();

const createValidRefund = (overrides = {}) => {
  const user = objectId();
  return {
    payment: objectId(),
    user,
    initiationType: REFUND_INITIATION_TYPES.USER_REQUEST,
    requestedByUser: user,
    requestedAmount: { amount: 5000, currency: "USD" },
    reasonCode: "TECHNICAL_FAILURE",
    reason: "The paid promotion could not be activated.",
    ...overrides,
  };
};

const expectInvalid = async (document, path) => {
  let validationError;
  try {
    await document.validate();
  } catch (error) {
    validationError = error;
  }

  expect(validationError).toBeInstanceOf(mongoose.Error.ValidationError);
  if (path) expect(validationError.errors[path]).toBeDefined();
};

describe("Refund model", () => {
  it("accepts a valid user refund request", async () => {
    const refund = new Refund(createValidRefund());
    await expect(refund.validate()).resolves.toBeUndefined();
    expect(refund.status).toBe(REFUND_STATUSES.PENDING);
    expect(refund.execution.status).toBe(REFUND_EXECUTION_STATUSES.NOT_STARTED);
  });

  it("requires payment and user references", async () => {
    await expectInvalid(new Refund(createValidRefund({ payment: undefined })), "payment");
    await expectInvalid(new Refund(createValidRefund({ user: undefined })), "user");
  });

  it("requires initiation type, requested amount, reason code, and reason", async () => {
    await expectInvalid(new Refund(createValidRefund({ initiationType: undefined })), "initiationType");
    await expectInvalid(new Refund(createValidRefund({ requestedAmount: undefined })), "requestedAmount");
    await expectInvalid(new Refund(createValidRefund({ reasonCode: undefined })), "reasonCode");
    await expectInvalid(new Refund(createValidRefund({ reason: undefined })), "reason");
  });

  it("rejects unsupported initiation and lifecycle statuses", async () => {
    await expectInvalid(new Refund(createValidRefund({ initiationType: "unknown" })), "initiationType");
    await expectInvalid(new Refund(createValidRefund({ status: "unknown" })), "status");
  });

  it("requires the requesting user for user-initiated refunds", async () => {
    await expectInvalid(new Refund(createValidRefund({ requestedByUser: null })), "requestedByUser");
  });

  it("requires the requesting user to own the payment", async () => {
    await expectInvalid(new Refund(createValidRefund({ requestedByUser: objectId() })), "requestedByUser");
  });

  it("rejects a zero refund amount", async () => {
    await expectInvalid(new Refund(createValidRefund({
      requestedAmount: { amount: 0, currency: "USD" },
    })), "requestedAmount");
  });

  it("does not allow an administrative initiator on a user request", async () => {
    await expectInvalid(new Refund(createValidRefund({ initiatedByStaff: objectId() })), "initiatedByStaff");
  });

  it("requires the initiating staff member for administrative refunds", async () => {
    await expectInvalid(new Refund(createValidRefund({
      initiationType: REFUND_INITIATION_TYPES.ADMIN_INITIATED,
      requestedByUser: null,
    })), "initiatedByStaff");
  });

  it("does not allow a user requester on an administrative refund", async () => {
    await expectInvalid(new Refund(createValidRefund({
      initiationType: REFUND_INITIATION_TYPES.ADMIN_INITIATED,
      initiatedByStaff: objectId(),
    })), "requestedByUser");
  });

  it("accepts a valid administrative refund", async () => {
    const refund = new Refund(createValidRefund({
      initiationType: REFUND_INITIATION_TYPES.ADMIN_INITIATED,
      requestedByUser: null,
      initiatedByStaff: objectId(),
    }));
    await expect(refund.validate()).resolves.toBeUndefined();
  });

  it("accepts an approved refund with a staff decision", async () => {
    const amount = { amount: 4000, currency: "USD" };
    const refund = new Refund(createValidRefund({
      status: REFUND_STATUSES.APPROVED,
      approvedAmount: amount,
      decision: {
        decision: REFUND_DECISIONS.APPROVED,
        decidedByStaff: objectId(),
        approvedAmount: amount,
        reason: "Approved after reviewing the evidence.",
      },
    }));
    await expect(refund.validate()).resolves.toBeUndefined();
  });

  it("accepts a partial approval that is lower than the requested amount", async () => {
    const amount = { amount: 2500, currency: "USD" };
    const refund = new Refund(createValidRefund({
      status: REFUND_STATUSES.APPROVED,
      approvedAmount: amount,
      decision: {
        decision: REFUND_DECISIONS.APPROVED,
        decidedByStaff: objectId(),
        approvedAmount: amount,
        reason: "Only the unused portion is eligible.",
      },
    }));
    await expect(refund.validate()).resolves.toBeUndefined();
  });

  it("rejects an approved amount with a different currency", async () => {
    const refund = new Refund(createValidRefund({
      status: REFUND_STATUSES.APPROVED,
      approvedAmount: { amount: 1000, currency: "LBP" },
      decision: {
        decision: REFUND_DECISIONS.APPROVED,
        decidedByStaff: objectId(),
        approvedAmount: { amount: 1000, currency: "LBP" },
        reason: "Approved.",
      },
    }));
    await expectInvalid(refund, "approvedAmount");
  });

  it("rejects an approved amount greater than requested", async () => {
    const amount = { amount: 6000, currency: "USD" };
    const refund = new Refund(createValidRefund({
      status: REFUND_STATUSES.APPROVED,
      approvedAmount: amount,
      decision: {
        decision: REFUND_DECISIONS.APPROVED,
        decidedByStaff: objectId(),
        approvedAmount: amount,
        reason: "Approved.",
      },
    }));
    await expectInvalid(refund, "approvedAmount");
  });

  it("requires an approved amount for approved refunds", async () => {
    await expectInvalid(new Refund(createValidRefund({ status: REFUND_STATUSES.APPROVED })), "approvedAmount");
  });

  it("requires an approved amount for completed refunds", async () => {
    await expectInvalid(new Refund(createValidRefund({ status: REFUND_STATUSES.COMPLETED })), "approvedAmount");
  });

  it("requires an approval decision for approved refunds", async () => {
    const refund = new Refund(createValidRefund({
      status: REFUND_STATUSES.APPROVED,
      approvedAmount: { amount: 5000, currency: "USD" },
    }));
    await expectInvalid(refund, "decision");
  });

  it("requires a rejection decision for rejected refunds", async () => {
    const refund = new Refund(createValidRefund({ status: REFUND_STATUSES.REJECTED }));
    await expectInvalid(refund, "decision");
  });

  it("accepts a rejected refund with a staff decision", async () => {
    const refund = new Refund(createValidRefund({
      status: REFUND_STATUSES.REJECTED,
      decision: {
        decision: REFUND_DECISIONS.REJECTED,
        decidedByStaff: objectId(),
        reason: "The submitted reason is not eligible.",
      },
    }));
    await expect(refund.validate()).resolves.toBeUndefined();
  });

  it("requires the decision amount to match the approved amount", async () => {
    const refund = new Refund(createValidRefund({
      status: REFUND_STATUSES.APPROVED,
      approvedAmount: { amount: 4000, currency: "USD" },
      decision: {
        decision: REFUND_DECISIONS.APPROVED,
        decidedByStaff: objectId(),
        approvedAmount: { amount: 3000, currency: "USD" },
        reason: "Approved.",
      },
    }));
    await expectInvalid(refund, "decision.approvedAmount");
  });

  it("requires completed wallet execution and references for completed refunds", async () => {
    const refund = new Refund(createValidRefund({
      status: REFUND_STATUSES.COMPLETED,
      approvedAmount: { amount: 5000, currency: "USD" },
      decision: {
        decision: REFUND_DECISIONS.APPROVED,
        decidedByStaff: objectId(),
        approvedAmount: { amount: 5000, currency: "USD" },
        reason: "Approved.",
      },
    }));
    await expectInvalid(refund, "execution.status");
    await expectInvalid(refund, "execution");
  });

  it("accepts a completed refund with wallet and ledger references", async () => {
    const refund = new Refund(createValidRefund({
      status: REFUND_STATUSES.COMPLETED,
      approvedAmount: { amount: 5000, currency: "USD" },
      decision: {
        decision: REFUND_DECISIONS.APPROVED,
        decidedByStaff: objectId(),
        approvedAmount: { amount: 5000, currency: "USD" },
        reason: "Approved.",
      },
      execution: {
        status: REFUND_EXECUTION_STATUSES.COMPLETED,
        wallet: objectId(),
        transaction: objectId(),
        idempotencyKey: "refund:wallet-credit:payment-001",
        attempts: 1,
        lastAttemptAt: new Date(),
        completedAt: new Date(),
      },
    }));
    await expect(refund.validate()).resolves.toBeUndefined();
  });

  it("does not allow completed execution with a non-completed refund status", async () => {
    const refund = new Refund(createValidRefund({
      execution: { status: REFUND_EXECUTION_STATUSES.COMPLETED },
    }));
    await expectInvalid(refund, "status");
  });

  it("supports failed wallet execution without losing the approval", async () => {
    const amount = { amount: 5000, currency: "USD" };
    const refund = new Refund(createValidRefund({
      status: REFUND_STATUSES.APPROVED,
      approvedAmount: amount,
      decision: {
        decision: REFUND_DECISIONS.APPROVED,
        decidedByStaff: objectId(),
        approvedAmount: amount,
        reason: "Approved.",
      },
      execution: {
        status: REFUND_EXECUTION_STATUSES.FAILED,
        attempts: 2,
        lastErrorCode: "WALLET_TEMPORARILY_UNAVAILABLE",
        lastErrorMessage: "Wallet credit could not be recorded.",
      },
    }));
    await expect(refund.validate()).resolves.toBeUndefined();
  });

  it("retains previous decisions for rejected and resubmitted requests", async () => {
    const refund = new Refund(createValidRefund({
      status: REFUND_STATUSES.PENDING,
      decisionHistory: [{
        decision: REFUND_DECISIONS.REJECTED,
        decidedByStaff: objectId(),
        reason: "The initial request did not include sufficient evidence.",
      }],
    }));
    await expect(refund.validate()).resolves.toBeUndefined();
    expect(refund.decisionHistory).toHaveLength(1);
  });

  it("retains request resubmission history", async () => {
    const refund = new Refund(createValidRefund({
      requestHistory: [{
        requestedAmount: { amount: 5000, currency: "USD" },
        reasonCode: "TECHNICAL_FAILURE",
        reason: "First request with initial evidence.",
        submittedByUser: objectId(),
      }],
    }));
    await expect(refund.validate()).resolves.toBeUndefined();
    expect(refund.requestHistory).toHaveLength(1);
  });

  it("rejects malformed request history entries", async () => {
    const refund = new Refund(createValidRefund({ requestHistory: [{ reason: "Missing amount and code" }] }));
    await expectInvalid(refund, "requestHistory.0.requestedAmount");
  });

  it("retains audit history", async () => {
    const refund = new Refund(createValidRefund({
      auditHistory: [{ action: "request_submitted", actorType: "user", actorUser: objectId() }],
    }));
    await expect(refund.validate()).resolves.toBeUndefined();
    expect(refund.auditHistory).toHaveLength(1);
  });

  it("rejects invalid audit actor types", async () => {
    const refund = new Refund(createValidRefund({
      auditHistory: [{ action: "request_submitted", actorType: "unknown" }],
    }));
    await expectInvalid(refund, "auditHistory.0.actorType");
  });

  it("accepts a cancelled refund with cancellation metadata", async () => {
    const refund = new Refund(createValidRefund({
      status: REFUND_STATUSES.CANCELLED,
      cancelledAt: new Date(),
      cancelledByUser: objectId(),
    }));
    await expect(refund.validate()).resolves.toBeUndefined();
  });

  it("rejects cancellation metadata on a non-cancelled refund", async () => {
    await expectInvalid(new Refund(createValidRefund({ cancelledAt: new Date() })), "cancelledAt");
  });

  it("requires cancellation metadata for cancelled user requests", async () => {
    await expectInvalid(new Refund(createValidRefund({ status: REFUND_STATUSES.CANCELLED })), "cancelledByUser");
  });

  it("rejects unknown top-level fields", () => {
    expect(() => new Refund(createValidRefund({ unknownField: true }))).toThrow(mongoose.Error.StrictModeError);
  });

  it("uses timestamps and disables the version key", () => {
    const refund = new Refund(createValidRefund());
    expect(refund.schema.options.timestamps).toBe(true);
    expect(refund.schema.options.versionKey).toBe(false);
  });

  it("defines a unique index for one refund per payment", () => {
    const index = Refund.schema.indexes().find(([keys]) => keys.payment === 1);
    expect(index?.[1]).toMatchObject({ unique: true, name: "refund_payment_unique" });
  });

  it("defines indexes for user history, processing queue, and retries", () => {
    const indexes = Refund.schema.indexes().map(([keys]) => keys);
    expect(indexes).toContainEqual({ user: 1, status: 1, createdAt: -1 });
    expect(indexes).toContainEqual({ status: 1, createdAt: 1 });
    expect(indexes).toContainEqual({ "execution.status": 1, "execution.lastAttemptAt": 1 });
  });

  it("registers the Refund model", () => {
    expect(mongoose.models.Refund).toBe(Refund);
  });
});
