import mongoose from "mongoose";

const REPORT_TARGET_TYPES = [
  "User",
  "Property",
  "Service",
  "Post",
  "Comment",
  "Review",
];

const REPORT_REASONS = [
  "fraud",
  "spam",
  "inaccurate",
  "inappropriate",
  "harassment",
  "impersonation",
  "scam",
  "other",
];

const REPORT_STATUSES = [
  "open",
  "under_review",
  "resolved",
  "dismissed",
  "canceled",
];

const REPORT_PRIORITIES = ["low", "medium", "high", "urgent"];

const evidenceSchema = new mongoose.Schema(
  {
    storagePath: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 500,
    },

    fileName: {
      type: String,
      trim: true,
      maxlength: 255,
    },

    mimeType: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },

    size: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: "Evidence size must be a positive integer.",
      },
    },
  },
  {
    _id: false,
    strict: "throw",
  },
);

const reportSchema = new mongoose.Schema(
  {
    // User who submitted the report.
    reporter: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },

    // Type and ID of the reported resource.
    targetType: {
      type: String,
      enum: REPORT_TARGET_TYPES,
      required: true,
      immutable: true,
    },

    targetId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      refPath: "targetType",
      immutable: true,
    },

    // Report information submitted by the user.
    title: {
      type: String,
      trim: true,
      maxlength: 120,
      default: "",
    },

    reasonCode: {
      type: String,
      enum: REPORT_REASONS,
      required: true,
    },

    description: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: "",
    },

    evidence: {
      type: [evidenceSchema],
      default: [],
      validate: {
        validator: (items) => items.length <= 5,
        message: "A report cannot contain more than 5 evidence files.",
      },
    },

    // Moderation management fields.
    status: {
      type: String,
      enum: REPORT_STATUSES,
      default: "open",
      required: true,
    },

    priority: {
      type: String,
      enum: REPORT_PRIORITIES,
      default: "medium",
      required: true,
    },

    assignedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    resolutionNote: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: "",
    },

    reviewedAt: {
      type: Date,
      default: null,
    },

    resolvedAt: {
      type: Date,
      default: null,
    },

    closedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    strict: "throw",
    versionKey: false,
  },
);

// A reporter's report history.
reportSchema.index(
  { reporter: 1, createdAt: -1 },
  { name: "reporter_report_history" },
);

// Find reports associated with a specific resource.
reportSchema.index(
  { targetType: 1, targetId: 1, createdAt: -1 },
  { name: "reported_resource_history" },
);

// Moderation queue.
reportSchema.index(
  { status: 1, priority: 1, createdAt: 1 },
  { name: "moderation_queue" },
);

// Reports assigned to a specific moderator.
reportSchema.index(
  { assignedTo: 1, status: 1, createdAt: -1 },
  { name: "assigned_moderator_reports" },
);

const Report = mongoose.models.Report || mongoose.model("Report", reportSchema);

export {
  REPORT_PRIORITIES,
  REPORT_REASONS,
  REPORT_STATUSES,
  REPORT_TARGET_TYPES,
};

export default Report;
