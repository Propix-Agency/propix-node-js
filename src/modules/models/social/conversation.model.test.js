
import mongoose from "mongoose";
import { describe, it, expect } from "vitest";

import Conversation, {
  CONVERSATION_TYPES,
  CONVERSATION_STATUSES,
  CONVERSATION_CONTEXT_TYPES,
  PARTICIPANT_ROLES,
} from "./conversation.model.js";

const createId = () => new mongoose.Types.ObjectId();

const createValidConversation = (overrides = {}) => {
  const creatorId = createId();

  return new Conversation({
    createdBy: creatorId,
    participants: [
      { user: creatorId },
      { user: createId() },
    ],
    ...overrides,
  });
};

const createValidGroupConversation = (overrides = {}) => {
  const creatorId = createId();

  return new Conversation({
    createdBy: creatorId,
    type: "group",
    title: "Project Discussion",
    participants: [
      { user: creatorId, role: "admin" },
      { user: createId(), role: "member" },
      { user: createId(), role: "member" },
    ],
    ...overrides,
  });
};

describe("Conversation Model", () => {
  describe("Schema Validation", () => {
    it("should create a valid direct conversation", async () => {
      const conversation = createValidConversation();

      await expect(conversation.validate()).resolves.toBeUndefined();
    });

    it("should create a valid group conversation", async () => {
      const conversation = createValidGroupConversation();

      await expect(conversation.validate()).resolves.toBeUndefined();
    });

    it("should require createdBy", async () => {
      const conversation = createValidConversation({
        createdBy: undefined,
      });

      await expect(conversation.validate()).rejects.toThrow(
        "createdBy"
      );
    });

    it("should require participants", async () => {
      const conversation = createValidConversation({
        participants: undefined,
      });

      await expect(conversation.validate()).rejects.toThrow(
        "participants"
      );
    });

    it("should reject an invalid createdBy ObjectId", async () => {
      const conversation = createValidConversation({
        createdBy: "invalid-id",
      });

      await expect(conversation.validate()).rejects.toThrow();
    });

    it("should reject an invalid participant user ObjectId", async () => {
      const conversation = createValidConversation({
        participants: [
          { user: "invalid-id" },
          { user: createId() },
        ],
      });

      await expect(conversation.validate()).rejects.toThrow();
    });

    it("should reject an unsupported conversation type", async () => {
      const conversation = createValidConversation({
        type: "channel",
      });

      await expect(conversation.validate()).rejects.toThrow(
        "type"
      );
    });

    it("should reject an unsupported conversation status", async () => {
      const conversation = createValidConversation({
        status: "pending",
      });

      await expect(conversation.validate()).rejects.toThrow(
        "status"
      );
    });

    it("should trim the conversation title", async () => {
      const conversation = createValidGroupConversation({
        title: "  Project Discussion  ",
      });

      await conversation.validate();

      expect(conversation.title).toBe("Project Discussion");
    });

    it("should reject a title longer than 120 characters", async () => {
      const conversation = createValidGroupConversation({
        title: "A".repeat(121),
      });

      await expect(conversation.validate()).rejects.toThrow(
        "title"
      );
    });

    it("should accept a title with exactly 120 characters", async () => {
      const conversation = createValidGroupConversation({
        title: "A".repeat(120),
      });

      await expect(conversation.validate()).resolves.toBeUndefined();
    });

    it("should reject unknown fields", () => {
      expect(() =>
        createValidConversation({
          unknownField: "unexpected",
        })
      ).toThrow(mongoose.Error.StrictModeError);
    });
  });

  describe("Conversation Type Validation", () => {
    it("should accept direct conversations", async () => {
      const conversation = createValidConversation({
        type: "direct",
      });

      await expect(conversation.validate()).resolves.toBeUndefined();
    });

    it("should accept group conversations", async () => {
      const conversation = createValidGroupConversation();

      await expect(conversation.validate()).resolves.toBeUndefined();
    });

    it("should require exactly two participants in direct conversations", async () => {
      const creatorId = createId();

      const conversation = createValidConversation({
        createdBy: creatorId,
        participants: [
          { user: creatorId },
          { user: createId() },
          { user: createId() },
        ],
      });

      await expect(conversation.validate()).rejects.toThrow(
        "A direct conversation must have exactly two participants."
      );
    });

    it("should require at least one administrator in group conversations", async () => {
      const creatorId = createId();

      const conversation = createValidGroupConversation({
        createdBy: creatorId,
        participants: [
          { user: creatorId, role: "member" },
          { user: createId(), role: "member" },
        ],
      });

      await expect(conversation.validate()).rejects.toThrow(
        "A group conversation must have at least one administrator."
      );
    });

    it("should require a title for group conversations", async () => {
      const conversation = createValidGroupConversation({
        title: "",
      });

      await expect(conversation.validate()).rejects.toThrow(
        "Group conversations must have a title."
      );
    });

    it("should reject a whitespace-only group title", async () => {
      const conversation = createValidGroupConversation({
        title: "   ",
      });

      await expect(conversation.validate()).rejects.toThrow(
        "Group conversations must have a title."
      );
    });

    it("should allow an empty title for direct conversations", async () => {
      const conversation = createValidConversation({
        title: "",
      });

      await expect(conversation.validate()).resolves.toBeUndefined();
    });
  });

  describe("Participant Validation", () => {
    it("should require a participant user", async () => {
      const creatorId = createId();

      const conversation = createValidConversation({
        createdBy: creatorId,
        participants: [
          { user: creatorId },
          {},
        ],
      });

      await expect(conversation.validate()).rejects.toThrow(
        "participants"
      );
    });

    it("should reject duplicate participants", async () => {
      const creatorId = createId();
      const secondUserId = createId();

      const conversation = createValidConversation({
        createdBy: creatorId,
        participants: [
          { user: creatorId },
          { user: secondUserId },
          { user: secondUserId },
        ],
      });

      await expect(conversation.validate()).rejects.toThrow(
        "A user cannot participate more than once in a conversation."
      );
    });

    it("should require the creator to be a participant", async () => {
      const conversation = createValidConversation({
        createdBy: createId(),
      });

      await expect(conversation.validate()).rejects.toThrow(
        "The conversation creator must be a participant."
      );
    });

    it("should accept member as a participant role", async () => {
      const conversation = createValidConversation();

      await expect(conversation.validate()).resolves.toBeUndefined();

      expect(conversation.participants[0].role).toBe("member");
    });

    it("should accept admin as a participant role", async () => {
      const conversation = createValidGroupConversation();

      await expect(conversation.validate()).resolves.toBeUndefined();

      expect(conversation.participants[0].role).toBe("admin");
    });

    it("should reject an unsupported participant role", async () => {
      const creatorId = createId();

      const conversation = createValidConversation({
        createdBy: creatorId,
        participants: [
          { user: creatorId, role: "moderator" },
          { user: createId() },
        ],
      });

      await expect(conversation.validate()).rejects.toThrow(
        "role"
      );
    });

it("should reject unknown participant fields", () => {
  const conversation = createValidConversation();

  expect(() =>
    conversation.participants[0].set({
      unknownField: "unexpected",
    })
  ).toThrow(mongoose.Error.StrictModeError);
});
  });

  describe("Context Validation", () => {
    it("should allow a conversation without context", async () => {
      const conversation = createValidConversation({
        contextType: null,
        contextId: null,
      });

      await expect(conversation.validate()).resolves.toBeUndefined();
    });

    it("should accept a Property context", async () => {
      const conversation = createValidConversation({
        contextType: "Property",
        contextId: createId(),
      });

      await expect(conversation.validate()).resolves.toBeUndefined();
    });

    it("should accept a Service context", async () => {
      const conversation = createValidConversation({
        contextType: "Service",
        contextId: createId(),
      });

      await expect(conversation.validate()).resolves.toBeUndefined();
    });

    it("should accept a Post context", async () => {
      const conversation = createValidConversation({
        contextType: "Post",
        contextId: createId(),
      });

      await expect(conversation.validate()).resolves.toBeUndefined();
    });

    it("should reject an unsupported context type", async () => {
      const conversation = createValidConversation({
        contextType: "User",
        contextId: createId(),
      });

      await expect(conversation.validate()).rejects.toThrow(
        "contextType"
      );
    });

    it("should reject contextType without contextId", async () => {
      const conversation = createValidConversation({
        contextType: "Property",
        contextId: null,
      });

      await expect(conversation.validate()).rejects.toThrow(
        "Context type and context ID must be provided together."
      );
    });

    it("should reject contextId without contextType", async () => {
      const conversation = createValidConversation({
        contextType: null,
        contextId: createId(),
      });

      await expect(conversation.validate()).rejects.toThrow(
        "Context type and context ID must be provided together."
      );
    });

    it("should reject an invalid contextId ObjectId", async () => {
      const conversation = createValidConversation({
        contextType: "Property",
        contextId: "invalid-id",
      });

      await expect(conversation.validate()).rejects.toThrow();
    });
  });

  describe("Closure Validation", () => {
    it("should allow an active conversation without closure metadata", async () => {
      const conversation = createValidConversation({
        status: "active",
        closedAt: null,
        closedBy: null,
      });

      await expect(conversation.validate()).resolves.toBeUndefined();
    });

    it("should accept a closed conversation with valid closure metadata", async () => {
      const conversation = createValidConversation({
        status: "closed",
        closedAt: new Date(),
        closedBy: createId(),
      });

      await expect(conversation.validate()).resolves.toBeUndefined();
    });

    it("should require closedAt for closed conversations", async () => {
      const conversation = createValidConversation({
        status: "closed",
        closedAt: null,
        closedBy: createId(),
      });

      await expect(conversation.validate()).rejects.toThrow(
        "A closed conversation must have a closure date."
      );
    });

    it("should require closedBy for closed conversations", async () => {
      const conversation = createValidConversation({
        status: "closed",
        closedAt: new Date(),
        closedBy: null,
      });

      await expect(conversation.validate()).rejects.toThrow(
        "A closed conversation must have a user who closed it."
      );
    });

    it("should reject closure metadata on active conversations", async () => {
      const conversation = createValidConversation({
        status: "active",
        closedAt: new Date(),
        closedBy: createId(),
      });

      await expect(conversation.validate()).rejects.toThrow(
        "An active conversation cannot have closure metadata."
      );
    });

    it("should reject an invalid closedBy ObjectId", async () => {
      const conversation = createValidConversation({
        status: "closed",
        closedAt: new Date(),
        closedBy: "invalid-id",
      });

      await expect(conversation.validate()).rejects.toThrow();
    });
  });

  describe("Participant Default Values", () => {
    it("should default participant role to member", () => {
      const conversation = createValidConversation();

      expect(conversation.participants[0].role).toBe("member");
    });

    it("should default joinedAt to the current date", () => {
      const beforeCreation = Date.now();
      const conversation = createValidConversation();
      const afterCreation = Date.now();

      const joinedAt = conversation.participants[0].joinedAt.getTime();

      expect(joinedAt).toBeGreaterThanOrEqual(beforeCreation);
      expect(joinedAt).toBeLessThanOrEqual(afterCreation);
    });

    it("should default lastReadAt to null", () => {
      const conversation = createValidConversation();

      expect(conversation.participants[0].lastReadAt).toBeNull();
    });

    it("should default isMuted to false", () => {
      const conversation = createValidConversation();

      expect(conversation.participants[0].isMuted).toBe(false);
    });

    it("should default isArchived to false", () => {
      const conversation = createValidConversation();

      expect(conversation.participants[0].isArchived).toBe(false);
    });

    it("should default isHidden to false", () => {
      const conversation = createValidConversation();

      expect(conversation.participants[0].isHidden).toBe(false);
    });

    it("should allow custom participant settings", () => {
      const conversation = createValidConversation({
        participants: [
          {
            user: createId(),
            role: "member",
            lastReadAt: new Date("2026-01-01"),
            isMuted: true,
            isArchived: true,
            isHidden: true,
          },
          { user: createId() },
        ],
      });

      const participant = conversation.participants[0];

      expect(participant.isMuted).toBe(true);
      expect(participant.isArchived).toBe(true);
      expect(participant.isHidden).toBe(true);
      expect(participant.lastReadAt).toBeInstanceOf(Date);
    });

    it("should not create an _id for participant subdocuments", () => {
      const conversation = createValidConversation();

      expect(conversation.participants[0]._id).toBeUndefined();
    });
  });

  describe("Default Values", () => {
    it("should default type to direct", () => {
      const conversation = createValidConversation({
        type: undefined,
      });

      expect(conversation.type).toBe("direct");
    });

    it("should default title to an empty string", () => {
      const conversation = createValidConversation({
        title: undefined,
      });

      expect(conversation.title).toBe("");
    });

    it("should default contextType to null", () => {
      const conversation = createValidConversation({
        contextType: undefined,
      });

      expect(conversation.contextType).toBeNull();
    });

    it("should default contextId to null", () => {
      const conversation = createValidConversation({
        contextId: undefined,
      });

      expect(conversation.contextId).toBeNull();
    });

    it("should default lastMessage to null", () => {
      const conversation = createValidConversation({
        lastMessage: undefined,
      });

      expect(conversation.lastMessage).toBeNull();
    });

    it("should default lastMessageAt to null", () => {
      const conversation = createValidConversation({
        lastMessageAt: undefined,
      });

      expect(conversation.lastMessageAt).toBeNull();
    });

    it("should default status to active", () => {
      const conversation = createValidConversation({
        status: undefined,
      });

      expect(conversation.status).toBe("active");
    });

    it("should default closedAt to null", () => {
      const conversation = createValidConversation({
        closedAt: undefined,
      });

      expect(conversation.closedAt).toBeNull();
    });

    it("should default closedBy to null", () => {
      const conversation = createValidConversation({
        closedBy: undefined,
      });

      expect(conversation.closedBy).toBeNull();
    });
  });

  describe("Reference Validation", () => {
    it("should reference User for createdBy", () => {
      expect(
        Conversation.schema.path("createdBy").options.ref
      ).toBe("User");
    });

    it("should reference User for participant user", () => {
      const participantSchema =
        Conversation.schema.path("participants").schema;

      expect(
        participantSchema.path("user").options.ref
      ).toBe("User");
    });

    it("should use refPath for contextId", () => {
      expect(
        Conversation.schema.path("contextId").options.refPath
      ).toBe("contextType");
    });

    it("should reference Message for lastMessage", () => {
      expect(
        Conversation.schema.path("lastMessage").options.ref
      ).toBe("Message");
    });

    it("should reference User for closedBy", () => {
      expect(
        Conversation.schema.path("closedBy").options.ref
      ).toBe("User");
    });
  });

  describe("Schema Configuration", () => {
    it("should use timestamps", () => {
      expect(Conversation.schema.options.timestamps).toBe(true);
    });

    it("should use strict throw mode", () => {
      expect(Conversation.schema.options.strict).toBe("throw");
    });

    it("should disable versionKey", () => {
      expect(Conversation.schema.options.versionKey).toBe(false);
    });

    it("should use the correct model name", () => {
      expect(Conversation.modelName).toBe("Conversation");
    });

    it("should make createdBy immutable", () => {
      expect(
        Conversation.schema.path("createdBy").options.immutable
      ).toBe(true);
    });

    it("should make type immutable", () => {
      expect(
        Conversation.schema.path("type").options.immutable
      ).toBe(true);
    });

    it("should make contextType immutable", () => {
      expect(
        Conversation.schema.path("contextType").options.immutable
      ).toBe(true);
    });

    it("should make contextId immutable", () => {
      expect(
        Conversation.schema.path("contextId").options.immutable
      ).toBe(true);
    });

    it("should configure participant schema with strict throw", () => {
      const participantSchema =
        Conversation.schema.path("participants").schema;

      expect(participantSchema.options.strict).toBe("throw");
    });

    it("should disable participant subdocument _id", () => {
      const participantSchema =
        Conversation.schema.path("participants").schema;

      expect(participantSchema.options._id).toBe(false);
    });

    it("should expose the expected conversation types", () => {
      expect(CONVERSATION_TYPES).toEqual([
        "direct",
        "group",
      ]);
    });

    it("should expose the expected conversation statuses", () => {
      expect(CONVERSATION_STATUSES).toEqual([
        "active",
        "closed",
      ]);
    });

    it("should expose the expected context types", () => {
      expect(CONVERSATION_CONTEXT_TYPES).toEqual([
        "Property",
        "Service",
        "Post",
      ]);
    });

    it("should expose the expected participant roles", () => {
      expect(PARTICIPANT_ROLES).toEqual([
        "member",
        "admin",
      ]);
    });
  });

  describe("Indexes", () => {
    const indexes = Conversation.schema.indexes();

    it("should define a user conversation list index", () => {
      const index = indexes.find(
        ([, options]) =>
          options.name === "user_conversation_list"
      );

      expect(index).toBeDefined();
      expect(index[0]).toEqual({
        "participants.user": 1,
        updatedAt: -1,
      });
    });

    it("should define a conversation status lookup index", () => {
      const index = indexes.find(
        ([, options]) =>
          options.name === "conversation_status_lookup"
      );

      expect(index).toBeDefined();
      expect(index[0]).toEqual({
        status: 1,
        updatedAt: -1,
      });
    });

    it("should define a conversation context lookup index", () => {
      const index = indexes.find(
        ([, options]) =>
          options.name === "conversation_context_lookup"
      );

      expect(index).toBeDefined();
      expect(index[0]).toEqual({
        contextType: 1,
        contextId: 1,
        updatedAt: -1,
      });
    });

    it("should define exactly three indexes", () => {
      expect(indexes).toHaveLength(3);
    });
  });
});
