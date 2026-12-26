import dns from "node:dns";

import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import User from "../../models/personas/users/user/user.model.js";
import Conversation from "../../models/social/conversation.model.js";
import Message from "../../models/social/message.model.js";

import {
  connectTestDatabase,
  disconnectTestDatabase,
} from "../../../tests/setup/testDatabase.js";

import {
  deleteMessage,
  editMessage,
  getConversationMessages,
  getMessageById,
  markConversationAsRead,
  markMessageAsRead,
  sendMessage,
} from "./message.service.js";

const createdUserIds = [];
const createdConversationIds = [];
const createdMessageIds = [];

const createUser = async (label) => {
  const user = await User.create({
    display_name: `${label} ${randomUUID().slice(0, 8)}`,
  });

  createdUserIds.push(user._id);

  return user;
};

describe("Message Service Integration", () => {
  beforeAll(async () => {
    console.log("BEFORE ALL: start");

    dns.setServers(["1.1.1.1", "8.8.8.8"]);
    console.log("BEFORE ALL: DNS configured");

    const records = await dns.promises.resolveSrv(
      "_mongodb._tcp.propix.9hhk5io.mongodb.net",
    );

    console.log("BEFORE ALL: SRV records resolved:", records.length);

    await connectTestDatabase();
    console.log("BEFORE ALL: database connected");

    await User.init();
    console.log("BEFORE ALL: User initialized");

    await Conversation.init();
    console.log("BEFORE ALL: Conversation initialized");

    await Message.init();
    console.log("BEFORE ALL: Message initialized");
  });

  afterAll(async () => {
    try {
      if (createdMessageIds.length) {
        await Message.collection.deleteMany({
          _id: { $in: createdMessageIds },
        });
      }

      if (createdConversationIds.length) {
        await Conversation.collection.deleteMany({
          _id: { $in: createdConversationIds },
        });
      }

      if (createdUserIds.length) {
        await User.collection.deleteMany({
          _id: { $in: createdUserIds },
        });
      }
    } finally {
      await disconnectTestDatabase();
    }
  });

  describe("sendMessage", () => {
    it("should persist the message and update conversation metadata", async () => {
      const sender = await createUser("Message Sender");
      const recipient = await createUser("Message Recipient");

      const conversation = await Conversation.create({
        createdBy: sender._id,
        type: "direct",
        participants: [
          {
            user: sender._id,
            role: "admin",
          },
          {
            user: recipient._id,
            role: "member",
          },
        ],
      });

      createdConversationIds.push(conversation._id);

      const message = await sendMessage(sender._id, {
        conversationId: conversation._id,
        type: "text",
        content: "Integration test message",
      });

      createdMessageIds.push(message._id);

      const savedMessage = await Message.findById(message._id);
      const updatedConversation = await Conversation.findById(conversation._id);

      expect(savedMessage).not.toBeNull();
      expect(savedMessage.content).toBe("Integration test message");
      expect(savedMessage.sender.toString()).toBe(sender._id.toString());

      expect(updatedConversation.lastMessage.toString()).toBe(
        savedMessage._id.toString(),
      );

      expect(updatedConversation.lastMessageAt).toEqual(savedMessage.createdAt);
    });
  });

  describe("editMessage", () => {
    it("should persist the edited message content and editedAt", async () => {
      const sender = await createUser("Message Editor");
      const recipient = await createUser("Message Recipient");

      const conversation = await Conversation.create({
        createdBy: sender._id,
        type: "direct",
        participants: [
          {
            user: sender._id,
            role: "admin",
          },
          {
            user: recipient._id,
            role: "member",
          },
        ],
      });

      createdConversationIds.push(conversation._id);

      const message = await sendMessage(sender._id, {
        conversationId: conversation._id,
        type: "text",
        content: "Original integration test message",
      });

      createdMessageIds.push(message._id);

      const originalCreatedAt = message.createdAt;

      const editedMessage = await editMessage(message._id, sender._id, {
        content: "Updated integration test message",
      });

      const savedMessage = await Message.findById(message._id);

      expect(editedMessage.content).toBe("Updated integration test message");

      expect(savedMessage.content).toBe("Updated integration test message");

      expect(savedMessage.editedAt).toBeInstanceOf(Date);
      expect(savedMessage.createdAt).toEqual(originalCreatedAt);
    });
  });

  describe("deleteMessage", () => {
    it("should soft-delete the message and persist deletion metadata", async () => {
      const sender = await createUser("Message Deleter");
      const recipient = await createUser("Message Recipient");

      const conversation = await Conversation.create({
        createdBy: sender._id,
        type: "direct",
        participants: [
          {
            user: sender._id,
            role: "admin",
          },
          {
            user: recipient._id,
            role: "member",
          },
        ],
      });

      createdConversationIds.push(conversation._id);

      const message = await sendMessage(sender._id, {
        conversationId: conversation._id,
        type: "text",
        content: "Message to be deleted",
      });

      createdMessageIds.push(message._id);

      const deletedMessage = await deleteMessage(message._id, sender._id);

      const savedMessage = await Message.findById(message._id);

      expect(deletedMessage.deletedAt).toBeInstanceOf(Date);
      expect(deletedMessage.deletedBy.toString()).toBe(sender._id.toString());

      expect(savedMessage.deletedAt).toBeInstanceOf(Date);
      expect(savedMessage.deletedBy.toString()).toBe(sender._id.toString());

      expect(savedMessage.content).toBe("Message to be deleted");
    });

    it("should restore the previous message as lastMessage when deleting the latest message", async () => {
      const sender = await createUser("Message Deleter");
      const recipient = await createUser("Message Recipient");

      const conversation = await Conversation.create({
        createdBy: sender._id,
        type: "direct",
        participants: [
          {
            user: sender._id,
            role: "admin",
          },
          {
            user: recipient._id,
            role: "member",
          },
        ],
      });

      createdConversationIds.push(conversation._id);

      const firstMessage = await sendMessage(sender._id, {
        conversationId: conversation._id,
        content: "First message",
      });

      createdMessageIds.push(firstMessage._id);

      const secondMessage = await sendMessage(sender._id, {
        conversationId: conversation._id,
        content: "Second message",
      });

      createdMessageIds.push(secondMessage._id);

      await deleteMessage(secondMessage._id, sender._id);

      const updatedConversation = await Conversation.findById(conversation._id);

      expect(updatedConversation.lastMessage.toString()).toBe(
        firstMessage._id.toString(),
      );

      expect(updatedConversation.lastMessageAt.getTime()).toBe(
        firstMessage.createdAt.getTime(),
      );
    });
  });

  describe("markMessageAsRead", () => {
    it("should persist the read receipt and update participant lastReadAt", async () => {
      const sender = await createUser("Message Sender");
      const reader = await createUser("Message Reader");

      const conversation = await Conversation.create({
        createdBy: sender._id,
        type: "direct",
        participants: [
          {
            user: sender._id,
            role: "admin",
          },
          {
            user: reader._id,
            role: "member",
          },
        ],
      });

      createdConversationIds.push(conversation._id);

      const message = await sendMessage(sender._id, {
        conversationId: conversation._id,
        type: "text",
        content: "Message to be marked as read",
      });

      createdMessageIds.push(message._id);

      const readMessage = await markMessageAsRead(message._id, reader._id);

      const savedMessage = await Message.findById(message._id);
      const savedConversation = await Conversation.findById(conversation._id);

      const readReceipt = savedMessage.readBy.find((receipt) =>
        receipt.user.equals(reader._id),
      );

      const savedParticipant = savedConversation.participants.find(
        (participant) => participant.user.equals(reader._id),
      );

      expect(readMessage.readBy).toHaveLength(2);
      expect(readReceipt).toBeDefined();
      expect(readReceipt.readAt).toBeInstanceOf(Date);

      expect(savedParticipant.lastReadAt).toBeInstanceOf(Date);
    });
  });

  describe("markConversationAsRead", () => {
    it("should mark all unread messages as read and update participant lastReadAt", async () => {
      const sender = await createUser("Conversation Sender");
      const reader = await createUser("Conversation Reader");

      const conversation = await Conversation.create({
        createdBy: sender._id,
        type: "direct",
        participants: [
          {
            user: sender._id,
            role: "admin",
          },
          {
            user: reader._id,
            role: "member",
          },
        ],
      });

      createdConversationIds.push(conversation._id);

      const firstMessage = await sendMessage(sender._id, {
        conversationId: conversation._id,
        type: "text",
        content: "First unread message",
      });

      const secondMessage = await sendMessage(sender._id, {
        conversationId: conversation._id,
        type: "text",
        content: "Second unread message",
      });

      createdMessageIds.push(firstMessage._id, secondMessage._id);

      const result = await markConversationAsRead(conversation._id, reader._id);

      const savedFirstMessage = await Message.findById(firstMessage._id);
      const savedSecondMessage = await Message.findById(secondMessage._id);
      const savedConversation = await Conversation.findById(conversation._id);

      const firstReadReceipt = savedFirstMessage.readBy.find((receipt) =>
        receipt.user.equals(reader._id),
      );

      const secondReadReceipt = savedSecondMessage.readBy.find((receipt) =>
        receipt.user.equals(reader._id),
      );

      const savedParticipant = savedConversation.participants.find(
        (participant) => participant.user.equals(reader._id),
      );

      expect(result.conversationId.equals(conversation._id)).toBe(true);
      expect(result.markedCount).toBe(2);

      expect(firstReadReceipt).toBeDefined();
      expect(firstReadReceipt.readAt).toEqual(result.readAt);

      expect(secondReadReceipt).toBeDefined();
      expect(secondReadReceipt.readAt).toEqual(result.readAt);

      expect(savedParticipant.lastReadAt).toEqual(result.readAt);
    });
  });

  describe("getMessageById", () => {
    it("should retrieve a message with its populated sender for a participant", async () => {
      const sender = await createUser("Message Detail Sender");
      const reader = await createUser("Message Detail Reader");

      const conversation = await Conversation.create({
        createdBy: sender._id,
        type: "direct",
        participants: [
          { user: sender._id, role: "admin" },
          { user: reader._id, role: "member" },
        ],
      });

      createdConversationIds.push(conversation._id);

      const message = await sendMessage(sender._id, {
        conversationId: conversation._id,
        type: "text",
        content: "Message detail integration test",
      });

      createdMessageIds.push(message._id);

      const result = await getMessageById(message._id, reader._id);

      expect(result._id.equals(message._id)).toBe(true);
      expect(result.sender).toBeDefined();
      expect(result.sender._id.equals(sender._id)).toBe(true);
    });
  });

  describe("getConversationMessages", () => {
    it("should retrieve conversation messages with pagination and populated senders", async () => {
      const sender = await createUser("Conversation Messages Sender");
      const reader = await createUser("Conversation Messages Reader");

      const conversation = await Conversation.create({
        createdBy: sender._id,
        type: "direct",
        participants: [
          { user: sender._id, role: "admin" },
          { user: reader._id, role: "member" },
        ],
      });

      createdConversationIds.push(conversation._id);

      const firstMessage = await sendMessage(sender._id, {
        conversationId: conversation._id,
        type: "text",
        content: "First integration message",
      });

      const secondMessage = await sendMessage(sender._id, {
        conversationId: conversation._id,
        type: "text",
        content: "Second integration message",
      });

      createdMessageIds.push(firstMessage._id, secondMessage._id);

      const result = await getConversationMessages(
        conversation._id,
        reader._id,
        { page: 1, limit: 1 },
      );

      expect(result.messages).toHaveLength(1);
      expect(result.messages[0]._id.equals(firstMessage._id)).toBe(true);
      expect(result.messages[0].sender._id.equals(sender._id)).toBe(true);

      expect(result.pagination).toEqual({
        page: 1,
        limit: 1,
        total: 2,
        pages: 2,
      });
    });

    it("should include deleted messages only when includeDeleted is true", async () => {
      const sender = await createUser("Deleted Messages Sender");
      const reader = await createUser("Deleted Messages Reader");

      const conversation = await Conversation.create({
        createdBy: sender._id,
        type: "direct",
        participants: [
          { user: sender._id, role: "admin" },
          { user: reader._id, role: "member" },
        ],
      });

      createdConversationIds.push(conversation._id);

      const firstMessage = await sendMessage(sender._id, {
        conversationId: conversation._id,
        type: "text",
        content: "Visible message",
      });

      const secondMessage = await sendMessage(sender._id, {
        conversationId: conversation._id,
        type: "text",
        content: "Deleted message",
      });

      createdMessageIds.push(firstMessage._id, secondMessage._id);

      await deleteMessage(secondMessage._id, sender._id);

      const defaultResult = await getConversationMessages(
        conversation._id,
        reader._id,
      );

      expect(defaultResult.messages).toHaveLength(1);
      expect(defaultResult.messages[0]._id.equals(firstMessage._id)).toBe(true);
      expect(defaultResult.pagination.total).toBe(1);

      const deletedIncludedResult = await getConversationMessages(
        conversation._id,
        reader._id,
        { includeDeleted: true },
      );

      expect(deletedIncludedResult.messages).toHaveLength(2);
      expect(
        deletedIncludedResult.messages.some((message) =>
          message._id.equals(secondMessage._id),
        ),
      ).toBe(true);
      expect(deletedIncludedResult.pagination.total).toBe(2);
    });

    it("should reject a non-participant user when retrieving messages", async () => {
      const sender = await createUser("Conversation Access Sender");
      const recipient = await createUser("Conversation Access Recipient");
      const outsider = await createUser("Conversation Access Outsider");

      const conversation = await Conversation.create({
        createdBy: sender._id,
        type: "direct",
        participants: [
          { user: sender._id, role: "admin" },
          { user: recipient._id, role: "member" },
        ],
      });

      createdConversationIds.push(conversation._id);

      const message = await sendMessage(sender._id, {
        conversationId: conversation._id,
        type: "text",
        content: "Private conversation message",
      });

      createdMessageIds.push(message._id);

      await expect(
        getConversationMessages(conversation._id, outsider._id),
      ).rejects.toMatchObject({
        statusCode: 403,
        code: "NOT_CONVERSATION_PARTICIPANT",
      });
    });

    it("should populate replyTo and its sender", async () => {
      const sender = await createUser("Reply Sender");

      const recipient = await createUser("Reply Recipient");

      const conversation = await Conversation.create({
        createdBy: sender._id,
        type: "direct",
        participants: [
          { user: sender._id, role: "admin" },
          { user: recipient._id, role: "member" },
        ],
      });

      createdConversationIds.push(conversation._id);

      const originalMessage = await sendMessage(sender._id, {
        conversationId: conversation._id,
        type: "text",
        content: "Original message",
      });

      createdMessageIds.push(originalMessage._id);

      const replyMessage = await sendMessage(recipient._id, {
        conversationId: conversation._id,
        type: "text",
        content: "Reply message",
        replyTo: originalMessage._id,
      });

      createdMessageIds.push(replyMessage._id);

      const result = await getConversationMessages(
        conversation._id,
        sender._id,
      );

      const populatedReply = result.messages.find(
        (message) => message._id.toString() === replyMessage._id.toString(),
      );

      expect(populatedReply.replyTo).toBeDefined();
      expect(populatedReply.replyTo._id.toString()).toBe(
        originalMessage._id.toString(),
      );

      expect(populatedReply.replyTo.sender.display_name).toBeDefined();
    });
  });
});
