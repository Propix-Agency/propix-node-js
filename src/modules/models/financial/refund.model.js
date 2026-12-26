import mongoose from "mongoose";

import moneySchema from "./money.schema.js";
import {
  REFUND_DECISIONS,
  REFUND_EXECUTION_STATUSES,
  REFUND_INITIATION_TYPES,
  REFUND_STATUSES,
} from "./financial.constants.js";

const { Schema, model, models } = mongoose;

const refundRequestHistorySchema = new Schema(
  {
    requestedAmount: { type: moneySchema, required: true },
    reasonCode: { type: String, required: true, trim: true, maxlength: 80 },
    reason: { type: String, required: true, trim: true, maxlength: 1000 },
    submittedAt: { type: Date, required: true, default: Date.now },
    submittedByUser: { type: Schema.Types.ObjectId, ref: "User", default: null },
    submittedByStaff: { type: Schema.Types.ObjectId, ref: "StaffProfile", default: null },
  },
  { _id: true, strict: "throw" },
);

const refundDecisionSchema = new Schema(
  {
    decision: { type: String, enum: Object.values(REFUND_DECISIONS), required: true },
    decidedByStaff: { type: Schema.Types.ObjectId, ref: "StaffProfile", required: true },
    decidedAt: { type: Date, required: true, default: Date.now },
    approvedAmount: { type: moneySchema, default: null },
    reason: { type: String, required: true, trim: true, maxlength: 1000 },
  },
  { _id: false, strict: "throw" },
);

const refundExecutionSchema = new Schema(
  {
    status: {
      type: String,
      enum: Object.values(REFUND_EXECUTION_STATUSES),
      required: true,
      default: REFUND_EXECUTION_STATUSES.NOT_STARTED,
    },
    wallet: { type: Schema.Types.ObjectId, ref: "Wallet", default: null },
    transaction: { type: Schema.Types.ObjectId, ref: "Transaction", default: null },
    idempotencyKey: { type: String, trim: true, maxlength: 150, default: null },
    attempts: { type: Number, min: 0, default: 0, validate: Number.isSafeInteger },
    lastAttemptAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    lastErrorCode: { type: String, trim: true, maxlength: 100, default: null },
    lastErrorMessage: { type: String, trim: true, maxlength: 500, default: null },
  },
  { _id: false, strict: "throw" },
);

const refundAuditEventSchema = new Schema(
  {
    action: { type: String, required: true, trim: true, maxlength: 80 },
    actorType: { type: String, required: true, enum: ["user", "staff", "system"] },
    actorUser: { type: Schema.Types.ObjectId, ref: "User", default: null },
    actorStaff: { type: Schema.Types.ObjectId, ref: "StaffProfile", default: null },
    occurredAt: { type: Date, required: true, default: Date.now },
    reason: { type: String, trim: true, maxlength: 1000, default: null },
  },
  { _id: true, strict: "throw" },
);

const refundSchema = new Schema(
  {
    payment: {
      type: Schema.Types.ObjectId,
      ref: "Payment",
      required: true,
      immutable: true,
    },
    user: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },
    initiationType: {
      type: String,
      required: true,
      enum: Object.values(REFUND_INITIATION_TYPES),
      immutable: true,
    },
    requestedByUser: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
      immutable: true,
    },
    initiatedByStaff: {
      type: Schema.Types.ObjectId,
      ref: "StaffProfile",
      default: null,
      immutable: true,
    },
    requestedAmount: { type: moneySchema, required: true },
    approvedAmount: { type: moneySchema, default: null },
    reasonCode: { type: String, required: true, trim: true, maxlength: 80 },
    reason: { type: String, required: true, trim: true, maxlength: 1000 },
    status: {
      type: String,
      required: true,
      enum: Object.values(REFUND_STATUSES),
      default: REFUND_STATUSES.PENDING,
    },
    decision: { type: refundDecisionSchema, default: null },
    decisionHistory: { type: [refundDecisionSchema], default: [] },
    execution: { type: refundExecutionSchema, default: () => ({}) },
    requestHistory: { type: [refundRequestHistorySchema], default: [] },
    auditHistory: { type: [refundAuditEventSchema], default: [] },
    cancelledAt: { type: Date, default: null },
    cancelledByUser: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true, strict: "throw", versionKey: false },
);

refundSchema.pre("validate", function validateRefund() {
  const requested = this.requestedAmount;
  const approved = this.approvedAmount;

  if (requested && requested.amount <= 0) {
    this.invalidate("requestedAmount", "Requested refund amount must be greater than zero.");
  }

  if (requested && approved) {
    if (requested.currency !== approved.currency) {
      this.invalidate("approvedAmount", "Refund currency must match the requested currency.");
    }
    if (approved.amount <= 0 || approved.amount > requested.amount) {
      this.invalidate("approvedAmount", "Approved refund must be positive and cannot exceed the requested amount.");
    }
  }

  if (this.initiationType === REFUND_INITIATION_TYPES.USER_REQUEST) {
    if (!this.requestedByUser) {
      this.invalidate("requestedByUser", "A user-requested refund must identify the requesting user.");
    } else if (this.user && this.requestedByUser.toString() !== this.user.toString()) {
      this.invalidate("requestedByUser", "The refund requester must be the payment owner.");
    }
    if (this.initiatedByStaff) {
      this.invalidate("initiatedByStaff", "A user-requested refund cannot have an administrative initiator.");
    }
  }

  if (this.initiationType === REFUND_INITIATION_TYPES.ADMIN_INITIATED) {
    if (!this.initiatedByStaff) {
      this.invalidate("initiatedByStaff", "An administrative refund must identify the initiating staff member.");
    }
    if (this.requestedByUser) {
      this.invalidate("requestedByUser", "An administrative refund cannot identify a user requester.");
    }
  }

  if ([REFUND_STATUSES.APPROVED, REFUND_STATUSES.COMPLETED].includes(this.status) && !approved) {
    this.invalidate("approvedAmount", "An approved or completed refund must have an approved amount.");
  }

  if (this.decision?.approvedAmount && approved &&
      (this.decision.approvedAmount.amount !== approved.amount ||
       this.decision.approvedAmount.currency !== approved.currency)) {
    this.invalidate("decision.approvedAmount", "Decision amount must match the refund approved amount.");
  }

  if (this.status === REFUND_STATUSES.REJECTED && this.decision?.decision !== REFUND_DECISIONS.REJECTED) {
    this.invalidate("decision", "A rejected refund must retain its rejection decision.");
  }

  if (this.status === REFUND_STATUSES.APPROVED && this.decision?.decision !== REFUND_DECISIONS.APPROVED) {
    this.invalidate("decision", "An approved refund must retain its approval decision.");
  }

  if (this.status === REFUND_STATUSES.COMPLETED) {
    if (this.execution?.status !== REFUND_EXECUTION_STATUSES.COMPLETED) {
      this.invalidate("execution.status", "A completed refund must have completed wallet execution.");
    }
    if (!this.execution?.wallet || !this.execution?.transaction || !this.execution?.completedAt) {
      this.invalidate("execution", "A completed refund must reference its wallet transaction and completion date.");
    }
  }

  if (this.execution?.status === REFUND_EXECUTION_STATUSES.COMPLETED && this.status !== REFUND_STATUSES.COMPLETED) {
    this.invalidate("status", "Refund status must be completed when wallet execution is completed.");
  }

  if (this.cancelledAt && this.status !== REFUND_STATUSES.CANCELLED) {
    this.invalidate("cancelledAt", "Cancellation date is only valid for a cancelled refund.");
  }

  if (this.status === REFUND_STATUSES.CANCELLED) {
    if (!this.cancelledAt || !this.cancelledByUser) {
      this.invalidate("cancelledByUser", "A user-cancelled refund must retain its actor and cancellation date.");
    }
    if (this.initiationType !== REFUND_INITIATION_TYPES.USER_REQUEST ||
        this.execution?.status !== REFUND_EXECUTION_STATUSES.NOT_STARTED || this.decision) {
      this.invalidate("status", "Only a pending user request can be cancelled before approval or execution.");
    }
  }
});

// Exactly one refund aggregate may exist for a payment. Rejected requests and
// justified resubmissions are retained in requestHistory on that aggregate.
refundSchema.index({ payment: 1 }, { unique: true, name: "refund_payment_unique" });
refundSchema.index({ user: 1, status: 1, createdAt: -1 }, { name: "refund_user_status_created" });
refundSchema.index({ status: 1, createdAt: 1 }, { name: "refund_status_created" });
refundSchema.index({ "execution.status": 1, "execution.lastAttemptAt": 1 }, { name: "refund_execution_retry" });

const Refund = models.Refund || model("Refund", refundSchema);

export { refundSchema, refundRequestHistorySchema, refundDecisionSchema, refundExecutionSchema, refundAuditEventSchema };
export default Refund;
