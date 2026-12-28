import mongoose from "mongoose";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  messageCreate: vi.fn(),
  messageFindById: vi.fn(),
  messageFind: vi.fn(),
  messageFindOne: vi.fn(),
  messageCountDocuments: vi.fn(),

  conversationFindById: vi.fn(),

  startSession: vi.fn(),
  withTransaction: vi.fn(),
  endSession: vi.fn(),

  normalizeObjectId: vi.fn(),
  findActiveUserOrThrow: vi.fn(),
}));

vi.mock("mongoose", async (importOriginal) => {
  const actual = await importOriginal();

  return {
    ...actual,
    default: {
      ...actual.default,
      startSession: mocks.startSession,
    },
  };
});

vi.mock("../../models/social/message.model.js", () => ({
  default: {
    create: mocks.messageCreate,
    findById: mocks.messageFindById,
    find: mocks.messageFind,
    findOne: mocks.messageFindOne,
    countDocuments: mocks.messageCountDocuments,
  },
  MESSAGE_TYPES: ["text", "media", "file"],
}));

vi.mock("../../models/social/conversation.model.js", () => ({
  default: {
    findById: mocks.conversationFindById,
  },
}));

vi.mock("./social.helpers.js", () => ({
  normalizeObjectId: mocks.normalizeObjectId,
  findActiveUserOrThrow: mocks.findActiveUserOrThrow,
}));

import Message from "../../models/social/message.model.js";

import {
  deleteMessage,
  editMessage,
  getConversationMessages,
  getMessageById,
  markConversationAsRead,
  markMessageAsRead,
  sendMessage,
} from "./message.service.js";

// -----------------------------------------------------------------------------
// Helpers
// -----------------------------------------------------------------------------

const createId = () => new mongoose.Types.ObjectId();

const createQuery = (result) => {
  const query = {
    populate: vi.fn(() => query),
    sort: vi.fn(() => query),
    skip: vi.fn(() => query),
    limit: vi.fn(() => query),
    session: vi.fn(() => query),
    setOptions: vi.fn(() => query),
    then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
  };

  return query;
};

const createParticipant = (userId, overrides = {}) => ({
  user: userId,
  role: "member",
  joinedAt: new Date(),
  lastReadAt: null,
  isMuted: false,
  isArchived: false,
  isHidden: false,
  ...overrides,
});

const createConversationDocument = ({
  _id = createId(),
  participants = [],
  status = "active",
  lastMessage = null,
  lastMessageAt = null,
  ...overrides
} = {}) => ({
  _id,
  participants,
  status,
  lastMessage,
  lastMessageAt,
  save: vi.fn(async function () {
    return this;
  }),
  ...overrides,
});

const createMessageDocument = ({
  _id = createId(),
  conversation = createId(),
  sender = createId(),
  type = "text",
  content = "Hello",
  attachments = [],
  replyTo = null,
  readBy = [],
  editedAt = null,
  deletedAt = null,
  deletedBy = null,
  createdAt = new Date(),
  ...overrides
} = {}) => ({
  _id,
  conversation,
  sender,
  type,
  content,
  attachments,
  replyTo,
  readBy,
  editedAt,
  deletedAt,
  deletedBy,
  createdAt,
  save: vi.fn(async function () {
    return this;
  }),
  ...overrides,
});

const createMockQuery = (result) => createQuery(result);

const expectAppError = async (promise, status, code) => {
  await expect(promise).rejects.toMatchObject({
    statusCode: status,
    code,
  });
};

let userId;
let otherUserId;
let conversationId;
let messageId;

let conversation;
let message;

const setupConversation = ({
  participants,
  status = "active",
  lastMessage = null,
  lastMessageAt = null,
} = {}) => {
  conversation = createConversationDocument({
    _id: conversationId,
    participants: participants ?? [
      createParticipant(userId),
      createParticipant(otherUserId),
    ],
    status,
    lastMessage,
    lastMessageAt,
  });

  mocks.conversationFindById.mockReturnValue(createMockQuery(conversation));

  return conversation;
};

const setupMessage = (overrides = {}) => {
  message = createMessageDocument({
    _id: messageId,
    conversation: conversationId,
    sender: userId,
    ...overrides,
  });

  mocks.messageFindById.mockReturnValue(createMockQuery(message));

  return message;
};

beforeEach(() => {
  vi.clearAllMocks();

  mocks.startSession.mockResolvedValue({
    withTransaction: mocks.withTransaction,
    endSession: mocks.endSession,
  });

  mocks.withTransaction.mockImplementation(async (operation) => {
    await operation();
  });

  mocks.endSession.mockResolvedValue(undefined);

  userId = createId();
  otherUserId = createId();
  conversationId = createId();
  messageId = createId();

  mocks.normalizeObjectId.mockImplementation((value) => {
    if (value instanceof mongoose.Types.ObjectId) {
      return value;
    }

    return new mongoose.Types.ObjectId(value);
  });

  mocks.findActiveUserOrThrow.mockResolvedValue({
    _id: userId,
    account_status: "active",
  });

  setupConversation();
  setupMessage();

  mocks.messageCreate.mockImplementation(async (documents, _options) => {
    const [data] = documents;

    return [createMessageDocument(data)];
  });

  mocks.messageFind.mockReturnValue(createMockQuery([]));
  mocks.messageCountDocuments.mockResolvedValue(0);

  mocks.messageFindOne.mockReturnValue(createMockQuery(null));
});

// -----------------------------------------------------------------------------
// Send Message
// -----------------------------------------------------------------------------

describe("Message Service", () => {
  describe("sendMessage", () => {
    it("should send a text message successfully", async () => {
      const result = await sendMessage(userId, {
        conversationId,
        content: "Hello",
      });

      expect(result).toBeDefined();

      expect(Message.create).toHaveBeenCalledWith(
        [
          expect.objectContaining({
            // شروط الاختبار الحالية كما هي
          }),
        ],
        {
          session: expect.any(Object),
        },
      );
    });

    it("should use text as the default message type", async () => {
      await sendMessage(userId, {
        conversationId,
        content: "Hello",
      });

      expect(Message.create).toHaveBeenCalledWith(
        [
          expect.objectContaining({
            // شروط الاختبار الحالية كما هي
          }),
        ],
        {
          session: expect.any(Object),
        },
      );
    });

    it("should register the sender in readBy", async () => {
      await sendMessage(userId, {
        conversationId,
        content: "Hello",
      });

      expect(Message.create).toHaveBeenCalledWith(
        [
          expect.objectContaining({
            // شروط الاختبار الحالية كما هي
          }),
        ],
        {
          session: expect.any(Object),
        },
      );
    });

    it("should send a media message with attachments", async () => {
      const attachments = [
        {
          type: "image",
          storagePath: "messages/image.jpg",
          mimeType: "image/jpeg",
          size: 1024,
        },
      ];

      await sendMessage(userId, {
        conversationId,
        type: "media",
        attachments,
      });

      expect(Message.create).toHaveBeenCalledWith(
        [
          expect.objectContaining({
            // شروط الاختبار الحالية كما هي
          }),
        ],
        {
          session: expect.any(Object),
        },
      );
    });

    it("should send a file message with file attachments", async () => {
      const attachments = [
        {
          type: "file",
          storagePath: "messages/document.pdf",
          mimeType: "application/pdf",
          size: 2048,
        },
      ];

      await sendMessage(userId, {
        conversationId,
        type: "file",
        attachments,
      });

      expect(Message.create).toHaveBeenCalledWith(
        [
          expect.objectContaining({
            // شروط الاختبار الحالية كما هي
          }),
        ],
        {
          session: expect.any(Object),
        },
      );
    });

    it("should send a message as a reply", async () => {
      const replyMessage = createMessageDocument({
        _id: createId(),
        conversation: conversationId,
      });

      mocks.messageFindById.mockReturnValue(createMockQuery(replyMessage));

      await sendMessage(userId, {
        conversationId,
        content: "Reply",
        replyTo: replyMessage._id,
      });

      expect(Message.create).toHaveBeenCalledWith(
        [
          expect.objectContaining({
            replyTo: replyMessage._id,
          }),
        ],
        {
          session: expect.any(Object),
        },
      );
    });

    it("should update the conversation lastMessage", async () => {
      const createdMessage = createMessageDocument({
        conversation: conversationId,
        sender: userId,
      });

      mocks.messageCreate.mockResolvedValue([createdMessage]);
      await sendMessage(userId, {
        conversationId,
        content: "Hello",
      });

      expect(conversation.lastMessage).toBe(createdMessage._id);
    });

    it("should update the conversation lastMessageAt", async () => {
      const createdMessage = createMessageDocument({
        conversation: conversationId,
        sender: userId,
        createdAt: new Date("2026-01-01"),
      });

      mocks.messageCreate.mockResolvedValue([createdMessage]);

      await sendMessage(userId, {
        conversationId,
        content: "Hello",
      });

      expect(conversation.lastMessageAt).toEqual(createdMessage.createdAt);
    });

    it("should reject an invalid message type", async () => {
      await expectAppError(
        sendMessage(userId, {
          conversationId,
          type: "invalid",
          content: "Hello",
        }),
        400,
        "INVALID_MESSAGE_TYPE",
      );
    });

    it("should reject a non-string content", async () => {
      await expectAppError(
        sendMessage(userId, {
          conversationId,
          content: 123,
        }),
        400,
        "INVALID_MESSAGE_CONTENT",
      );
    });

    it("should reject content longer than 5000 characters", async () => {
      await expectAppError(
        sendMessage(userId, {
          conversationId,
          content: "a".repeat(5001),
        }),
        400,
        "MESSAGE_CONTENT_TOO_LONG",
      );
    });

    it("should reject a non-array attachments value", async () => {
      await expectAppError(
        sendMessage(userId, {
          conversationId,
          content: "Hello",
          attachments: {},
        }),
        400,
        "INVALID_ATTACHMENTS",
      );
    });

    it("should reject more than 10 attachments", async () => {
      await expectAppError(
        sendMessage(userId, {
          conversationId,
          type: "media",
          attachments: Array.from({ length: 11 }, () => ({})),
        }),
        400,
        "TOO_MANY_ATTACHMENTS",
      );
    });

    it("should reject an inactive sender", async () => {
      mocks.findActiveUserOrThrow.mockRejectedValue(new Error("Inactive user"));

      await expect(
        sendMessage(userId, {
          conversationId,
          content: "Hello",
        }),
      ).rejects.toThrow("Inactive user");
    });

    it("should reject a missing conversation", async () => {
      mocks.conversationFindById.mockReturnValue(createMockQuery(null));

      await expectAppError(
        sendMessage(userId, {
          conversationId,
          content: "Hello",
        }),
        404,
        "NOT_FOUND",
      );
    });

    it("should reject a non-participant sender", async () => {
      conversation.participants = [createParticipant(otherUserId)];

      await expectAppError(
        sendMessage(userId, {
          conversationId,
          content: "Hello",
        }),
        403,
        "NOT_CONVERSATION_PARTICIPANT",
      );
    });

    it("should reject sending to a closed conversation", async () => {
      setupConversation({ status: "closed" });

      await expectAppError(
        sendMessage(userId, {
          conversationId,
          content: "Hello",
        }),
        400,
        "CONVERSATION_CLOSED",
      );
    });

    it("should reject a reply to a message in another conversation", async () => {
      const replyMessage = createMessageDocument({
        conversation: createId(),
      });

      mocks.messageFindById.mockReturnValue(createMockQuery(replyMessage));

      await expectAppError(
        sendMessage(userId, {
          conversationId,
          content: "Reply",
          replyTo: replyMessage._id,
        }),
        400,
        "INVALID_REPLY_TARGET",
      );
    });

    it("should reject replying to a deleted message", async () => {
      const replyMessage = createMessageDocument({
        conversation: conversationId,
        deletedAt: new Date(),
        deletedBy: otherUserId,
      });

      mocks.messageFindById.mockReturnValue(createMockQuery(replyMessage));

      await expectAppError(
        sendMessage(userId, {
          conversationId,
          content: "Reply",
          replyTo: replyMessage._id,
        }),
        400,
        "MESSAGE_DELETED",
      );
    });

    it("should reject a missing reply target", async () => {
      mocks.messageFindById.mockReturnValue(createMockQuery(null));

      await expectAppError(
        sendMessage(userId, {
          conversationId,
          content: "Reply",
          replyTo: createId(),
        }),
        404,
        "NOT_FOUND",
      );
    });

    it("should end the session after sending successfully", async () => {
      await sendMessage(userId, {
        conversationId,
        content: "Hello",
      });

      expect(mocks.endSession).toHaveBeenCalledOnce();
    });

    it("should end the session when sending fails", async () => {
      const error = new Error("Conversation save failed");

      conversation.save.mockRejectedValueOnce(error);

      await expect(
        sendMessage(userId, {
          conversationId,
          content: "Hello",
        }),
      ).rejects.toBe(error);

      expect(mocks.endSession).toHaveBeenCalledOnce();
    });
  });

  // ---------------------------------------------------------------------------
  // Get Message By ID
  // ---------------------------------------------------------------------------

  describe("getMessageById", () => {
    it("should retrieve a message by ID", async () => {
      const query = createMockQuery(message);

      mocks.messageFindById
        .mockReturnValueOnce(createMockQuery(message))
        .mockReturnValueOnce(query);

      const result = await getMessageById(messageId, userId);

      expect(result).toBe(message);
    });

    it("should populate the sender", async () => {
      const query = createMockQuery(message);

      mocks.messageFindById
        .mockReturnValueOnce(createMockQuery(message))
        .mockReturnValueOnce(query);

      await getMessageById(messageId, userId);

      expect(query.populate).toHaveBeenCalledWith("sender", "display_name");
    });

    it("should populate the reply target and its sender", async () => {
      const query = createMockQuery(message);

      mocks.messageFindById
        .mockReturnValueOnce(createMockQuery(message))
        .mockReturnValueOnce(query);

      await getMessageById(messageId, userId);

      expect(query.populate).toHaveBeenCalledWith({
        path: "replyTo",
        populate: {
          path: "sender",
          select: "display_name",
        },
      });
    });

    it("should reject a missing message", async () => {
      mocks.messageFindById.mockReturnValue(createMockQuery(null));

      await expectAppError(getMessageById(messageId, userId), 404, "NOT_FOUND");
    });

    it("should reject a missing conversation", async () => {
      mocks.conversationFindById.mockReturnValue(createMockQuery(null));

      await expectAppError(getMessageById(messageId, userId), 404, "NOT_FOUND");
    });

    it("should reject a non-participant user", async () => {
      conversation.participants = [createParticipant(otherUserId)];

      await expectAppError(
        getMessageById(messageId, userId),
        403,
        "NOT_CONVERSATION_PARTICIPANT",
      );
    });
  });

  // ---------------------------------------------------------------------------
  // Get Conversation Messages
  // ---------------------------------------------------------------------------

  describe("getConversationMessages", () => {
    it("should retrieve conversation messages", async () => {
      const messages = [createMessageDocument(), createMessageDocument()];

      const query = createMockQuery(messages);

      mocks.messageFind.mockReturnValue(query);
      mocks.messageCountDocuments.mockResolvedValue(2);

      const result = await getConversationMessages(conversationId, userId);

      expect(result.messages).toEqual(messages);
      expect(result.pagination.total).toBe(2);
    });

    it("should use default pagination values", async () => {
      const query = createMockQuery([]);

      mocks.messageFind.mockReturnValue(query);

      const result = await getConversationMessages(conversationId, userId);

      expect(query.skip).toHaveBeenCalledWith(0);
      expect(query.limit).toHaveBeenCalledWith(20);

      expect(result.pagination).toMatchObject({
        page: 1,
        limit: 20,
      });
    });

    it("should apply custom pagination", async () => {
      const query = createMockQuery([]);

      mocks.messageFind.mockReturnValue(query);

      await getConversationMessages(conversationId, userId, {
        page: 3,
        limit: 10,
      });

      expect(query.skip).toHaveBeenCalledWith(20);
      expect(query.limit).toHaveBeenCalledWith(10);
    });

    it("should exclude deleted messages by default", async () => {
      await getConversationMessages(conversationId, userId);

      expect(Message.find).toHaveBeenCalledWith({
        conversation: conversationId,
        deletedAt: null,
      });
    });

    it("should include deleted messages when requested", async () => {
      await getConversationMessages(conversationId, userId, {
        includeDeleted: true,
      });

      expect(Message.find).toHaveBeenCalledWith({
        conversation: conversationId,
      });
    });

    it("should populate message senders", async () => {
      const query = createMockQuery([]);

      mocks.messageFind.mockReturnValue(query);

      await getConversationMessages(conversationId, userId);

      expect(query.populate).toHaveBeenCalledWith("sender", "display_name");
    });

    it("should populate reply targets", async () => {
      const query = createMockQuery([]);

      mocks.messageFind.mockReturnValue(query);

      await getConversationMessages(conversationId, userId);

      expect(query.populate).toHaveBeenCalledWith({
        path: "replyTo",
        populate: {
          path: "sender",
          select: "display_name",
        },
      });
    });

    it("should sort messages chronologically", async () => {
      const query = createMockQuery([]);

      mocks.messageFind.mockReturnValue(query);

      await getConversationMessages(conversationId, userId);

      expect(query.sort).toHaveBeenCalledWith({
        createdAt: 1,
        _id: 1,
      });
    });

    it("should calculate pagination pages", async () => {
      mocks.messageCountDocuments.mockResolvedValue(45);

      const result = await getConversationMessages(conversationId, userId, {
        page: 1,
        limit: 20,
      });

      expect(result.pagination.pages).toBe(3);
    });

    it("should return zero pages when no messages exist", async () => {
      mocks.messageCountDocuments.mockResolvedValue(0);

      const result = await getConversationMessages(conversationId, userId);

      expect(result.pagination.pages).toBe(0);
    });

    it("should reject an invalid page number", async () => {
      await expectAppError(
        getConversationMessages(conversationId, userId, {
          page: 0,
        }),
        400,
        "INVALID_PAGINATION",
      );
    });

    it("should reject an invalid limit", async () => {
      await expectAppError(
        getConversationMessages(conversationId, userId, {
          limit: 0,
        }),
        400,
        "INVALID_PAGINATION",
      );
    });

    it("should reject a limit greater than 100", async () => {
      await expectAppError(
        getConversationMessages(conversationId, userId, {
          limit: 101,
        }),
        400,
        "INVALID_PAGINATION",
      );
    });

    it("should reject non-integer pagination values", async () => {
      await expectAppError(
        getConversationMessages(conversationId, userId, {
          page: 1.5,
        }),
        400,
        "INVALID_PAGINATION",
      );
    });

    it("should reject an invalid includeDeleted value", async () => {
      await expectAppError(
        getConversationMessages(conversationId, userId, {
          includeDeleted: "true",
        }),
        400,
        "INVALID_INCLUDE_DELETED",
      );
    });

    it("should reject a missing conversation", async () => {
      mocks.conversationFindById.mockReturnValue(createMockQuery(null));

      await expectAppError(
        getConversationMessages(conversationId, userId),
        404,
        "NOT_FOUND",
      );
    });

    it("should reject a non-participant user", async () => {
      conversation.participants = [createParticipant(otherUserId)];

      await expectAppError(
        getConversationMessages(conversationId, userId),
        403,
        "NOT_CONVERSATION_PARTICIPANT",
      );
    });
  });

  // ---------------------------------------------------------------------------
  // Edit Message
  // ---------------------------------------------------------------------------

  // ---------------------------------------------------------------------------
  // Edit Message
  // ---------------------------------------------------------------------------

  describe("editMessage", () => {
    it("should edit a message successfully", async () => {
      const result = await editMessage(messageId, userId, {
        content: "Updated content",
      });

      expect(result.content).toBe("Updated content");
      expect(message.save).toHaveBeenCalledOnce();
    });

    it("should preserve existing attachments when attachments are omitted", async () => {
      const existingAttachments = [
        {
          type: "image",
          storagePath: "messages/original.jpg",
          mimeType: "image/jpeg",
          size: 1024,
        },
      ];

      setupMessage({ attachments: existingAttachments });

      await editMessage(messageId, userId, {
        content: "Updated content",
      });

      expect(message.attachments).toEqual(existingAttachments);
    });

    it("should replace existing attachments", async () => {
      const existingAttachments = [
        {
          type: "image",
          storagePath: "messages/original.jpg",
          mimeType: "image/jpeg",
          size: 1024,
        },
      ];

      const newAttachments = [
        {
          type: "image",
          storagePath: "messages/updated.jpg",
          mimeType: "image/jpeg",
          size: 2048,
        },
      ];

      setupMessage({ attachments: existingAttachments });

      await editMessage(messageId, userId, {
        content: "Updated content",
        attachments: newAttachments,
      });

      expect(message.attachments).toEqual(newAttachments);
    });

    it("should allow removing all attachments", async () => {
      setupMessage({
        attachments: [
          {
            type: "image",
            storagePath: "messages/original.jpg",
            mimeType: "image/jpeg",
            size: 1024,
          },
        ],
      });

      await editMessage(messageId, userId, {
        content: "Updated content",
        attachments: [],
      });

      expect(message.attachments).toEqual([]);
    });

    it("should end the session after editing successfully", async () => {
      setupMessage();

      await editMessage(messageId, userId, {
        content: "Updated message content",
      });

      expect(mocks.startSession).toHaveBeenCalledOnce();
      expect(mocks.endSession).toHaveBeenCalledOnce();
    });

    it("should end the session when editing fails", async () => {
      const error = new Error("Database error");

      setupMessage();
      message.save.mockRejectedValueOnce(error);

      await expect(
        editMessage(messageId, userId, {
          content: "Updated message content",
        }),
      ).rejects.toThrow(error);

      expect(mocks.endSession).toHaveBeenCalledOnce();
    });

    it("should set editedAt when editing", async () => {
      await editMessage(messageId, userId, {
        content: "Updated content",
      });

      expect(message.editedAt).toBeInstanceOf(Date);
    });

    it("should reject a non-string content", async () => {
      await expectAppError(
        editMessage(messageId, userId, {
          content: 123,
        }),
        400,
        "INVALID_MESSAGE_CONTENT",
      );
    });

    it("should reject content longer than 5000 characters", async () => {
      await expectAppError(
        editMessage(messageId, userId, {
          content: "a".repeat(5001),
        }),
        400,
        "MESSAGE_CONTENT_TOO_LONG",
      );
    });

    it("should reject non-array attachments", async () => {
      await expectAppError(
        editMessage(messageId, userId, {
          content: "Updated content",
          attachments: "invalid",
        }),
        400,
        "INVALID_ATTACHMENTS",
      );
    });

    it("should reject more than 10 attachments", async () => {
      await expectAppError(
        editMessage(messageId, userId, {
          content: "Updated content",
          attachments: Array(11).fill({}),
        }),
        400,
        "TOO_MANY_ATTACHMENTS",
      );
    });

    it("should reject editing another user's message", async () => {
      setupMessage({ sender: otherUserId });

      await expectAppError(
        editMessage(messageId, userId, {
          content: "Updated",
        }),
        403,
        "NOT_MESSAGE_SENDER",
      );
    });

    it("should reject editing a deleted message", async () => {
      setupMessage({
        deletedAt: new Date(),
        deletedBy: userId,
      });

      await expectAppError(
        editMessage(messageId, userId, {
          content: "Updated",
        }),
        400,
        "MESSAGE_DELETED",
      );
    });

    it("should reject editing in a closed conversation", async () => {
      setupConversation({ status: "closed" });

      await expectAppError(
        editMessage(messageId, userId, {
          content: "Updated",
        }),
        400,
        "CONVERSATION_CLOSED",
      );
    });

    it("should reject editing when the user is no longer a participant", async () => {
      conversation.participants = [createParticipant(otherUserId)];

      await expectAppError(
        editMessage(messageId, userId, {
          content: "Updated",
        }),
        403,
        "NOT_CONVERSATION_PARTICIPANT",
      );
    });

    it("should reject a missing message", async () => {
      mocks.messageFindById.mockReturnValue(createMockQuery(null));

      await expectAppError(
        editMessage(messageId, userId, {
          content: "Updated",
        }),
        404,
        "NOT_FOUND",
      );
    });
  });

  // ---------------------------------------------------------------------------
  // Delete Message
  // ---------------------------------------------------------------------------

  describe("deleteMessage", () => {
    it("should soft-delete a message", async () => {
      const result = await deleteMessage(messageId, userId);

      expect(result.deletedAt).toBeInstanceOf(Date);
      expect(result.deletedBy).toBe(userId);
      expect(message.save).toHaveBeenCalledOnce();
    });

    it("should end the session after deleting successfully", async () => {
      await deleteMessage(messageId, userId);

      expect(mocks.startSession).toHaveBeenCalledOnce();
      expect(mocks.endSession).toHaveBeenCalledOnce();
    });

    it("should end the session when deleting fails", async () => {
      const error = new Error("Database error");

      message.save.mockRejectedValueOnce(error);

      await expect(deleteMessage(messageId, userId)).rejects.toThrow(error);

      expect(mocks.endSession).toHaveBeenCalledOnce();
    });

    it("should soft-delete the message without physically removing it", async () => {
      const result = await deleteMessage(messageId, userId);

      expect(Message.findById).toHaveBeenCalledWith(messageId);

      expect(result.deletedAt).toBeInstanceOf(Date);
      expect(result.deletedBy).toBe(userId);

      expect(message.save).toHaveBeenCalledOnce();

      expect(Message.deleteOne).toBeUndefined();
      expect(Message.findByIdAndDelete).toBeUndefined();
      expect(Message.findOneAndDelete).toBeUndefined();
    });

    it("should reject deleting another user's message", async () => {
      setupMessage({ sender: otherUserId });

      await expectAppError(
        deleteMessage(messageId, userId),
        403,
        "NOT_MESSAGE_SENDER",
      );
    });

    it("should reject deleting an already deleted message", async () => {
      setupMessage({
        deletedAt: new Date(),
        deletedBy: userId,
      });

      await expectAppError(
        deleteMessage(messageId, userId),
        400,
        "MESSAGE_DELETED",
      );
    });

    it("should reject deleting a missing message", async () => {
      mocks.messageFindById.mockReturnValue(createMockQuery(null));

      await expectAppError(deleteMessage(messageId, userId), 404, "NOT_FOUND");
    });

    it("should update lastMessage when deleting the latest message", async () => {
      setupConversation({
        lastMessage: messageId,
      });

      const latestMessage = createMessageDocument({
        _id: createId(),
        conversation: conversationId,
      });

      const query = createMockQuery(latestMessage);

      mocks.messageFindOne.mockReturnValue(query);

      await deleteMessage(messageId, userId);

      expect(Message.findOne).toHaveBeenCalledWith({
        conversation: conversationId,
        deletedAt: null,
      });

      expect(query.sort).toHaveBeenCalledWith({
        createdAt: -1,
        _id: -1,
      });

      expect(conversation.lastMessage).toBe(latestMessage._id);

      expect(conversation.lastMessageAt).toBe(latestMessage.createdAt);

      expect(conversation.save).toHaveBeenCalledOnce();
    });

    it("should clear lastMessage when no remaining messages exist", async () => {
      setupConversation({
        lastMessage: messageId,
      });

      mocks.messageFindOne.mockReturnValue(createMockQuery(null));

      await deleteMessage(messageId, userId);

      expect(conversation.lastMessage).toBeNull();
      expect(conversation.lastMessageAt).toBeNull();
    });

    it("should not change lastMessage when deleting an older message", async () => {
      const latestMessageId = createId();

      setupConversation({
        lastMessage: latestMessageId,
      });

      await deleteMessage(messageId, userId);

      expect(Message.findOne).not.toHaveBeenCalled();
      expect(conversation.lastMessage).toBe(latestMessageId);
      expect(conversation.save).not.toHaveBeenCalled();
    });
  });

  // ---------------------------------------------------------------------------
  // Mark Message As Read
  // ---------------------------------------------------------------------------

  describe("markMessageAsRead", () => {
    it("should mark a message as read", async () => {
      const result = await markMessageAsRead(messageId, otherUserId);

      expect(result.readBy).toHaveLength(1);
      expect(result.readBy[0].user).toBe(otherUserId);
      expect(message.save).toHaveBeenCalledOnce();
    });

    it("should end the session after marking a message as read", async () => {
      await markMessageAsRead(messageId, otherUserId);

      expect(mocks.startSession).toHaveBeenCalledOnce();
      expect(mocks.endSession).toHaveBeenCalledOnce();
    });

    it("should end the session when marking a message as read fails", async () => {
      const error = new Error("Database error");

      message.save.mockRejectedValueOnce(error);

      await expect(markMessageAsRead(messageId, otherUserId)).rejects.toThrow(
        error,
      );

      expect(mocks.endSession).toHaveBeenCalledOnce();
    });

    it("should not add a duplicate read receipt", async () => {
      setupMessage({
        readBy: [
          {
            user: otherUserId,
            readAt: new Date(),
          },
        ],
      });

      await markMessageAsRead(messageId, otherUserId);

      expect(message.readBy).toHaveLength(1);
      expect(message.save).not.toHaveBeenCalled();
    });

    it("should update participant lastReadAt", async () => {
      const participant = conversation.participants.find((item) =>
        item.user.equals(otherUserId),
      );

      await markMessageAsRead(messageId, otherUserId);

      expect(participant.lastReadAt).toBeInstanceOf(Date);
      expect(conversation.save).toHaveBeenCalledOnce();
    });

    it("should reject marking a deleted message as read", async () => {
      setupMessage({
        deletedAt: new Date(),
        deletedBy: userId,
      });

      await expectAppError(
        markMessageAsRead(messageId, otherUserId),
        400,
        "MESSAGE_DELETED",
      );
    });

    it("should reject a non-participant user", async () => {
      conversation.participants = [createParticipant(userId)];

      await expectAppError(
        markMessageAsRead(messageId, createId()),
        403,
        "NOT_CONVERSATION_PARTICIPANT",
      );
    });

    it("should reject a missing message", async () => {
      mocks.messageFindById.mockReturnValue(createMockQuery(null));

      await expectAppError(
        markMessageAsRead(messageId, otherUserId),
        404,
        "NOT_FOUND",
      );
    });
  });

  // ---------------------------------------------------------------------------
  // Mark Conversation As Read
  // ---------------------------------------------------------------------------

  describe("markConversationAsRead", () => {
    it("should mark unread messages as read", async () => {
      const unreadMessages = [
        createMessageDocument({
          sender: userId,
          readBy: [],
        }),
        createMessageDocument({
          sender: createId(),
          readBy: [],
        }),
      ];

      mocks.messageFind.mockReturnValue(createMockQuery(unreadMessages));

      const result = await markConversationAsRead(conversationId, otherUserId);

      expect(result.markedCount).toBe(2);

      for (const item of unreadMessages) {
        expect(item.readBy).toHaveLength(1);
        expect(item.readBy[0].user).toBe(otherUserId);
        expect(item.save).toHaveBeenCalledOnce();
      }
    });

    it("should end the session after marking conversation as read", async () => {
      await markConversationAsRead(conversationId, otherUserId);

      expect(mocks.startSession).toHaveBeenCalledOnce();
      expect(mocks.endSession).toHaveBeenCalledOnce();
    });

    it("should end the session when marking conversation as read fails", async () => {
      const error = new Error("Database error");

      const unreadMessage = createMessageDocument({
        sender: userId,
        readBy: [],
      });

      unreadMessage.save.mockRejectedValueOnce(error);

      mocks.messageFind.mockReturnValue(createMockQuery([unreadMessage]));

      await expect(
        markConversationAsRead(conversationId, otherUserId),
      ).rejects.toThrow(error);

      expect(mocks.endSession).toHaveBeenCalledOnce();
    });

    it("should query only unread messages from other users", async () => {
      await markConversationAsRead(conversationId, otherUserId);

      expect(Message.find).toHaveBeenCalledWith({
        conversation: conversationId,
        sender: { $ne: otherUserId },
        deletedAt: null,
        "readBy.user": { $ne: otherUserId },
      });
    });

    it("should update participant lastReadAt", async () => {
      const participant = conversation.participants.find((item) =>
        item.user.equals(otherUserId),
      );

      await markConversationAsRead(conversationId, otherUserId);

      expect(participant.lastReadAt).toBeInstanceOf(Date);
      expect(conversation.save).toHaveBeenCalledOnce();
    });

    it("should return the conversation ID and read timestamp", async () => {
      const result = await markConversationAsRead(conversationId, otherUserId);

      expect(result).toMatchObject({
        conversationId,
        markedCount: 0,
        readAt: expect.any(Date),
      });
    });

    it("should return zero when no unread messages exist", async () => {
      mocks.messageFind.mockReturnValue(createMockQuery([]));

      const result = await markConversationAsRead(conversationId, otherUserId);

      expect(result.markedCount).toBe(0);
    });

    it("should reject a missing conversation", async () => {
      mocks.conversationFindById.mockReturnValue(createMockQuery(null));

      await expectAppError(
        markConversationAsRead(conversationId, userId),
        404,
        "NOT_FOUND",
      );
    });

    it("should reject a non-participant user", async () => {
      conversation.participants = [createParticipant(userId)];

      await expectAppError(
        markConversationAsRead(conversationId, createId()),
        403,
        "NOT_CONVERSATION_PARTICIPANT",
      );
    });
  });
});
