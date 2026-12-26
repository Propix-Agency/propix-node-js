
import mongoose from "mongoose";

const CONVERSATION_TYPES = [
  "direct",
  "group",
];

const CONVERSATION_STATUSES = [
  "active",
  "closed",
];

const CONVERSATION_CONTEXT_TYPES = [
  "Property",
  "Service",
  "Post",
];

const PARTICIPANT_ROLES = [
  "member",
  "admin",
];

const participantSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    role: {
      type: String,
      enum: PARTICIPANT_ROLES,
      default: "member",
      required: true,
    },

    joinedAt: {
      type: Date,
      default: Date.now,
      required: true,
    },

    lastReadAt: {
      type: Date,
      default: null,
    },

    isMuted: {
      type: Boolean,
      default: false,
    },

    isArchived: {
      type: Boolean,
      default: false,
    },

    isHidden: {
      type: Boolean,
      default: false,
    },
  },
  {
    _id: false,
    strict: "throw",
  }
);

const conversationSchema = new mongoose.Schema(
  {
    // Conversation creator.
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },

    // Direct or group conversation.
    type: {
      type: String,
      enum: CONVERSATION_TYPES,
      required: true,
      default: "direct",
      immutable: true,
    },

    title: {
      type: String,
      trim: true,
      maxlength: 120,
      default: "",
    },

    // Conversation participants and their individual settings.
    participants: {
      type: [participantSchema],
      required: true,
      validate: {
        validator: (items) => items.length >= 2,
        message: "A conversation must have at least two participants.",
      },
    },

    // Optional resource associated with the conversation.
    contextType: {
      type: String,
      enum: CONVERSATION_CONTEXT_TYPES,
      default: null,
      immutable: true,
    },

    contextId: {
      type: mongoose.Schema.Types.ObjectId,
      refPath: "contextType",
      default: null,
      immutable: true,
    },

    // Latest message reference and timestamp.
    lastMessage: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Message",
      default: null,
    },

    lastMessageAt: {
      type: Date,
      default: null,
    },

    status: {
      type: String,
      enum: CONVERSATION_STATUSES,
      default: "active",
      required: true,
    },

    closedAt: {
      type: Date,
      default: null,
    },

    closedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  {
    timestamps: true,
    strict: "throw",
    versionKey: false,
  }
);

// Validate conversation structure.
conversationSchema.pre("validate", function () {
  const participantIds = this.participants.map((participant) =>
    participant.user?.toString()
  );

  // A user cannot participate more than once.
  if (new Set(participantIds).size !== participantIds.length) {
    this.invalidate(
      "participants",
      "A user cannot participate more than once in a conversation."
    );
  }

  // The creator must be a participant.
  const creatorIsParticipant = this.participants.some(
    (participant) =>
      participant.user &&
      this.createdBy &&
      participant.user.equals(this.createdBy)
  );

  if (this.createdBy && !creatorIsParticipant) {
    this.invalidate(
      "createdBy",
      "The conversation creator must be a participant."
    );
  }

  // Direct conversations must have exactly two participants.
if (this.type === "direct" && this.participants.length > 2) {
  this.invalidate(
    "participants",
    "A direct conversation must have exactly two participants.",
  );
}

  // Group conversations must have at least one administrator.
  if (
    this.type === "group" &&
    !this.participants.some(
      (participant) => participant.role === "admin"
    )
  ) {
    this.invalidate(
      "participants",
      "A group conversation must have at least one administrator."
    );
  }

  // Group conversations require a title.
  if (
    this.type === "group" &&
    !this.title?.trim()
  ) {
    this.invalidate(
      "title",
      "Group conversations must have a title."
    );
  }

  // Context type and ID must be provided together.
  if (Boolean(this.contextType) !== Boolean(this.contextId)) {
    this.invalidate(
      "contextId",
      "Context type and context ID must be provided together."
    );
  }

  // Closed conversations require closure metadata.
  if (this.status === "closed") {
    if (!this.closedAt) {
      this.invalidate(
        "closedAt",
        "A closed conversation must have a closure date."
      );
    }

    if (!this.closedBy) {
      this.invalidate(
        "closedBy",
        "A closed conversation must have a user who closed it."
      );
    }
  }

  if (this.status === "active" && (this.closedAt || this.closedBy)) {
    this.invalidate(
      "status",
      "An active conversation cannot have closure metadata."
    );
  }
});

// Find conversations belonging to a user.
conversationSchema.index(
  { "participants.user": 1, updatedAt: -1 },
  { name: "user_conversation_list" }
);

// Filter conversations by status.
conversationSchema.index(
  { status: 1, updatedAt: -1 },
  { name: "conversation_status_lookup" }
);

// Find conversations associated with a resource.
conversationSchema.index(
  { contextType: 1, contextId: 1, updatedAt: -1 },
  { name: "conversation_context_lookup" }
);

const Conversation =
  mongoose.models.Conversation ||
  mongoose.model("Conversation", conversationSchema);

export {
  CONVERSATION_TYPES,
  CONVERSATION_STATUSES,
  CONVERSATION_CONTEXT_TYPES,
  PARTICIPANT_ROLES,
};

export default Conversation;
