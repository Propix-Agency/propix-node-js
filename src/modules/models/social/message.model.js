import mongoose from "mongoose";

const MESSAGE_TYPES = ["text", "media", "file"];

const ATTACHMENT_TYPES = ["image", "video", "audio", "file"];

const attachmentSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: ATTACHMENT_TYPES,
      required: true,
    },

    storagePath: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500,
    },

    fileName: {
      type: String,
      trim: true,
      maxlength: 255,
      default: "",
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
        message: "Attachment size must be a positive integer.",
      },
    },

    durationSeconds: {
      type: Number,
      min: 0,
      default: null,
    },

    thumbnailPath: {
      type: String,
      trim: true,
      maxlength: 500,
      default: null,
    },
  },
  {
    _id: false,
    strict: "throw",
  },
);

const readReceiptSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    readAt: {
      type: Date,
      default: Date.now,
      required: true,
    },
  },
  {
    _id: false,
    strict: "throw",
  },
);

const messageSchema = new mongoose.Schema(
  {
    // Conversation containing this message.
    conversation: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Conversation",
      required: true,
      immutable: true,
    },

    // User who sent the message.
    sender: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },

    type: {
      type: String,
      enum: MESSAGE_TYPES,
      required: true,
      default: "text",
      immutable: true,
    },

    content: {
      type: String,
      trim: true,
      maxlength: 5000,
      default: "",
    },

    attachments: {
      type: [attachmentSchema],
      default: [],
      validate: [
        {
          validator: (items) => items.length <= 10,
          message: "A message cannot contain more than 10 attachments.",
        },
      ],
    },

    // Message being replied to.
    replyTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Message",
      default: null,
      immutable: true,
    },

    // Users who have read this message.
    readBy: {
      type: [readReceiptSchema],
      default: [],
    },

    // Last edit timestamp.
    editedAt: {
      type: Date,
      default: null,
    },

    // Soft deletion metadata.
    deletedAt: {
      type: Date,
      default: null,
    },

    deletedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  {
    timestamps: true,
    strict: "throw",
    versionKey: false,
  },
);

// Validate message content and attachment consistency.
messageSchema.pre("validate", function () {
  const hasContent = Boolean(this.content?.trim());
  const hasAttachments = this.attachments.length > 0;

  if (this.type === "text" && !hasContent) {
    this.invalidate("content", "Text messages must contain content.");
  }

  if (this.type === "text" && hasAttachments) {
    this.invalidate("attachments", "Text messages cannot contain attachments.");
  }

  if ((this.type === "media" || this.type === "file") && !hasAttachments) {
    this.invalidate(
      "attachments",
      "Media and file messages must contain at least one attachment.",
    );
  }

  if (this.type === "media") {
    const hasInvalidAttachment = this.attachments.some(
      (attachment) => attachment.type === "file",
    );

    if (hasInvalidAttachment) {
      this.invalidate(
        "attachments",
        "Media messages can only contain image, video, or audio attachments.",
      );
    }
  }

  if (this.type === "file") {
    const hasInvalidAttachment = this.attachments.some(
      (attachment) => attachment.type !== "file",
    );

    if (hasInvalidAttachment) {
      this.invalidate(
        "attachments",
        "File messages can only contain file attachments.",
      );
    }
  }

  // Validate optional attachment metadata against attachment type.
  this.attachments.forEach((attachment) => {
    if (
      attachment.durationSeconds != null &&
      !["video", "audio"].includes(attachment.type)
    ) {
      this.invalidate(
        "attachments",
        "Duration is only allowed for video and audio attachments.",
      );
    }

    if (
      attachment.durationSeconds != null &&
      !Number.isInteger(attachment.durationSeconds)
    ) {
      this.invalidate("attachments", "Attachment duration must be an integer.");
    }

    if (attachment.thumbnailPath !== null && attachment.type === "file") {
      this.invalidate(
        "attachments",
        "Thumbnail is not allowed for file attachments.",
      );
    }
  });

  // A user cannot be registered as a reader more than once.
  const readerIds = this.readBy.map((receipt) => receipt.user?.toString());

  if (new Set(readerIds).size !== readerIds.length) {
    this.invalidate(
      "readBy",
      "A user can only appear once in the read receipts.",
    );
  }

  // A message cannot reply to itself.
  if (this._id && this.replyTo && this._id.equals(this.replyTo)) {
    this.invalidate("replyTo", "A message cannot reply to itself.");
  }

  // Deletion metadata must be consistent.
  if (this.deletedAt && !this.deletedBy) {
    this.invalidate(
      "deletedBy",
      "The user who deleted the message is required.",
    );
  }

  if (!this.deletedAt && this.deletedBy) {
    this.invalidate(
      "deletedAt",
      "Deletion date is required when deletedBy is set.",
    );
  }
});

// Retrieve messages in chronological order within a conversation.
messageSchema.index(
  { conversation: 1, createdAt: 1 },
  { name: "conversation_message_history" },
);

// Retrieve messages sent by a user.
messageSchema.index(
  { sender: 1, createdAt: -1 },
  { name: "sender_message_history" },
);

// Find replies to a specific message.
messageSchema.index({ replyTo: 1 }, { name: "message_replies" });

const Message =
  mongoose.models.Message || mongoose.model("Message", messageSchema);

export { MESSAGE_TYPES, ATTACHMENT_TYPES };

export default Message;
