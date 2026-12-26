
import mongoose from "mongoose";

export const NOTIFICATION_TYPES = Object.freeze([
  "messages",
  "property_updates",
  "service_updates",
  "account_updates",
  "promotions",
  "social_updates",
  "system_updates",
]);

export const NOTIFICATION_ENTITY_TYPES = Object.freeze([
  "Property",
  "Service",
  "Message",
  "Conversation",
  "Review",
  "Post",
  "Comment",
  "User",
  "Wish",
]);

const notificationSchema = new mongoose.Schema(
  {
    user_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },

    type: {
      type: String,
      required: true,
      enum: NOTIFICATION_TYPES,
      immutable: true,
    },

    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 150,
    },

    body: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1000,
    },

    entity_type: {
      type: String,
      enum: NOTIFICATION_ENTITY_TYPES,
      immutable: true,
    },

    entity_id: {
      type: mongoose.Schema.Types.ObjectId,
      refPath: "entity_type",
      immutable: true,
    },

    is_read: {
      type: Boolean,
      default: false,
      required: true,
    },

    read_at: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    strict: "throw",
    versionKey: false,
  }
);

// Validate the relationship between entity_type and entity_id.
notificationSchema.pre("validate", function () {
  const hasEntityType = this.entity_type != null;
  const hasEntityId = this.entity_id != null;

  if (hasEntityType !== hasEntityId) {
    this.invalidate(
      hasEntityType ? "entity_id" : "entity_type",
      "entity_type and entity_id must be provided together."
    );
  }

  if (this.is_read && this.read_at == null) {
    this.invalidate(
      "read_at",
      "read_at is required when the notification is read."
    );
  }

  if (!this.is_read && this.read_at != null) {
    this.invalidate(
      "read_at",
      "read_at must be null when the notification is unread."
    );
  }
});

// Retrieve a user's notifications in chronological order.
notificationSchema.index(
  { user_id: 1, createdAt: -1 },
  { name: "notification_user_timeline" }
);

// Retrieve read or unread notifications for a user.
notificationSchema.index(
  { user_id: 1, is_read: 1, createdAt: -1 },
  { name: "notification_user_read_status" }
);

const Notification =
  mongoose.models.Notification ||
  mongoose.model("Notification", notificationSchema);

export default Notification;
