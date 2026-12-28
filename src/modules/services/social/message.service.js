import mongoose from "mongoose";

import Message, { MESSAGE_TYPES } from "../../models/social/message.model.js";

import Conversation from "../../models/social/conversation.model.js";

import { normalizeObjectId, findActiveUserOrThrow } from "./social.helpers.js";

import {
  AppError,
  NotFound,
} from "../../../middlewares/errorHandling/appError.js";

const MAX_MESSAGE_CONTENT_LENGTH = 5000;
const MAX_ATTACHMENTS = 10;

const validatePagination = (page = 1, limit = 20) => {
  if (
    !Number.isInteger(page) ||
    !Number.isInteger(limit) ||
    page < 1 ||
    limit < 1 ||
    limit > 100
  ) {
    throw new AppError(
      400,
      "Invalid pagination parameters.",
      "INVALID_PAGINATION",
    );
  }

  return { page, limit };
};

const findConversationOrThrow = async (conversationId, session = null) => {
  const normalizedId = normalizeObjectId(conversationId, "conversationId");

  let query = Conversation.findById(normalizedId).setOptions({
    defaults: false,
  });

  if (session) {
    query = query.session(session);
  }

  const conversation = await query;

  if (!conversation) {
    throw NotFound("Conversation not found.");
  }

  return conversation;
};

const findMessageOrThrow = async (messageId, session = null) => {
  const normalizedId = normalizeObjectId(messageId, "messageId");

  let query = Message.findById(normalizedId).setOptions({
    defaults: false,
  });

  if (session) {
    query = query.session(session);
  }

  const message = await query;

  if (!message) {
    throw NotFound("Message not found.");
  }

  return message;
};

const findParticipantOrThrow = (conversation, userId) => {
  const participant = conversation.participants.find((item) =>
    item.user.equals(userId),
  );

  if (!participant) {
    throw new AppError(
      403,
      "You are not a participant in this conversation.",
      "NOT_CONVERSATION_PARTICIPANT",
    );
  }

  return participant;
};

const assertConversationActive = (conversation) => {
  if (conversation.status !== "active") {
    throw new AppError(
      400,
      "This conversation is closed.",
      "CONVERSATION_CLOSED",
    );
  }
};

const assertMessageNotDeleted = (message) => {
  if (message.deletedAt) {
    throw new AppError(
      400,
      "This message has been deleted.",
      "MESSAGE_DELETED",
    );
  }
};

const assertMessageSender = (message, userId) => {
  if (!message.sender.equals(userId)) {
    throw new AppError(
      403,
      "Only the message sender can perform this action.",
      "NOT_MESSAGE_SENDER",
    );
  }
};

const assertValidMessageType = (type) => {
  if (!MESSAGE_TYPES.includes(type)) {
    throw new AppError(400, "Invalid message type.", "INVALID_MESSAGE_TYPE");
  }
};

const assertValidContent = (content) => {
  if (typeof content !== "string") {
    throw new AppError(
      400,
      "Message content must be a string.",
      "INVALID_MESSAGE_CONTENT",
    );
  }

  if (content.length > MAX_MESSAGE_CONTENT_LENGTH) {
    throw new AppError(
      400,
      "Message content cannot exceed 5000 characters.",
      "MESSAGE_CONTENT_TOO_LONG",
    );
  }
};

const assertValidAttachments = (attachments) => {
  if (!Array.isArray(attachments)) {
    throw new AppError(
      400,
      "Attachments must be an array.",
      "INVALID_ATTACHMENTS",
    );
  }

  if (attachments.length > MAX_ATTACHMENTS) {
    throw new AppError(
      400,
      "A message cannot contain more than 10 attachments.",
      "TOO_MANY_ATTACHMENTS",
    );
  }
};

const findMessageConversationOrThrow = async (message, session = null) => {
  let query = Conversation.findById(message.conversation).setOptions({
    defaults: false,
  });

  if (session) {
    query = query.session(session);
  }

  const conversation = await query;

  if (!conversation) {
    throw NotFound("Conversation not found.");
  }

  return conversation;
};

/**
 * Send a message.
 */
/**
 * Send a message.
 */
export const sendMessage = async (
  senderId,
  {
    conversationId,
    type = "text",
    content = "",
    attachments = [],
    replyTo = null,
  } = {},
) => {
  const normalizedSenderId = normalizeObjectId(senderId, "senderId");

  const normalizedConversationId = normalizeObjectId(
    conversationId,
    "conversationId",
  );

  assertValidMessageType(type);
  assertValidContent(content);
  assertValidAttachments(attachments);

  await findActiveUserOrThrow(normalizedSenderId);

  const session = await mongoose.startSession();

  try {
    let createdMessage;

    await session.withTransaction(async () => {
      const conversation = await findConversationOrThrow(
        normalizedConversationId,
        session,
      );

      findParticipantOrThrow(conversation, normalizedSenderId);
      assertConversationActive(conversation);

      let normalizedReplyTo = null;

      if (replyTo !== null) {
        normalizedReplyTo = normalizeObjectId(replyTo, "replyTo");

        const repliedMessage = await findMessageOrThrow(
          normalizedReplyTo,
          session,
        );

        if (!repliedMessage.conversation.equals(conversation._id)) {
          throw new AppError(
            400,
            "You can only reply to messages in the same conversation.",
            "INVALID_REPLY_TARGET",
          );
        }

        assertMessageNotDeleted(repliedMessage);
      }

      const [message] = await Message.create(
        [
          {
            conversation: conversation._id,
            sender: normalizedSenderId,
            type,
            content,
            attachments,
            replyTo: normalizedReplyTo,
            readBy: [
              {
                user: normalizedSenderId,
                readAt: new Date(),
              },
            ],
          },
        ],
        { session },
      );

      conversation.lastMessage = message._id;
      conversation.lastMessageAt = message.createdAt;

      await conversation.save({ session });

      createdMessage = message;
    });

    return createdMessage;
  } finally {
    await session.endSession();
  }
};

/**
 * Get a message by ID.
 */
export const getMessageById = async (messageId, userId) => {
  const normalizedUserId = normalizeObjectId(userId, "userId");

  const message = await findMessageOrThrow(messageId);
  const conversation = await findMessageConversationOrThrow(message);

  findParticipantOrThrow(conversation, normalizedUserId);

  return Message.findById(message._id)
    .populate("sender", "display_name")
    .populate({
      path: "replyTo",
      populate: {
        path: "sender",
        select: "display_name",
      },
    });
};

/**
 * Get messages belonging to a conversation.
 */
export const getConversationMessages = async (
  conversationId,
  userId,
  { page = 1, limit = 20, includeDeleted = false } = {},
) => {
  const normalizedUserId = normalizeObjectId(userId, "userId");
  const normalizedConversationId = normalizeObjectId(
    conversationId,
    "conversationId",
  );

  const pagination = validatePagination(page, limit);

  if (typeof includeDeleted !== "boolean") {
    throw new AppError(
      400,
      "includeDeleted must be a boolean.",
      "INVALID_INCLUDE_DELETED",
    );
  }

  const conversation = await findConversationOrThrow(normalizedConversationId);

  findParticipantOrThrow(conversation, normalizedUserId);

  const filter = {
    conversation: normalizedConversationId,
  };

  if (!includeDeleted) {
    filter.deletedAt = null;
  }

  const skip = (pagination.page - 1) * pagination.limit;

  const [messages, total] = await Promise.all([
    Message.find(filter)
      .populate("sender", "display_name")
      .populate({
        path: "replyTo",
        populate: {
          path: "sender",
          select: "display_name",
        },
      })
      .sort({ createdAt: 1, _id: 1 })
      .skip(skip)
      .limit(pagination.limit),

    Message.countDocuments(filter),
  ]);

  return {
    messages,
    pagination: {
      page: pagination.page,
      limit: pagination.limit,
      total,
      pages: Math.ceil(total / pagination.limit),
    },
  };
};

/**
 * Edit a message's content and optionally replace its attachments.
 */
export const editMessage = async (
  messageId,
  senderId,
  { content, attachments } = {},
) => {
  const normalizedSenderId = normalizeObjectId(senderId, "senderId");

  assertValidContent(content);

  if (attachments !== undefined) {
    assertValidAttachments(attachments);
  }

  await findActiveUserOrThrow(normalizedSenderId);

  const session = await mongoose.startSession();

  try {
    let editedMessage;

    await session.withTransaction(async () => {
      const message = await findMessageOrThrow(messageId, session);

      assertMessageSender(message, normalizedSenderId);
      assertMessageNotDeleted(message);

      const conversation = await findMessageConversationOrThrow(
        message,
        session,
      );

      findParticipantOrThrow(conversation, normalizedSenderId);
      assertConversationActive(conversation);

      message.content = content;

      if (attachments !== undefined) {
        message.attachments = attachments;
      }

      message.editedAt = new Date();

      await message.save({ session });

      editedMessage = message;
    });

    return editedMessage;
  } finally {
    await session.endSession();
  }
};

/**
 * Soft-delete a message.
 */
export const deleteMessage = async (messageId, userId) => {
  const normalizedUserId = normalizeObjectId(userId, "userId");

  await findActiveUserOrThrow(normalizedUserId);

  const session = await mongoose.startSession();

  try {
    let deletedMessage;

    await session.withTransaction(async () => {
      const message = await findMessageOrThrow(messageId, session);

      assertMessageSender(message, normalizedUserId);
      assertMessageNotDeleted(message);

      const conversation = await findMessageConversationOrThrow(
        message,
        session,
      );

      findParticipantOrThrow(conversation, normalizedUserId);

      message.deletedAt = new Date();
      message.deletedBy = normalizedUserId;

      await message.save({ session });

      // Keep the conversation's last-message reference consistent.
      if (
        conversation.lastMessage &&
        conversation.lastMessage.equals(message._id)
      ) {
        const latestMessage = await Message.findOne({
          conversation: conversation._id,
          deletedAt: null,
        })
          .sort({ createdAt: -1, _id: -1 })
          .session(session);

        conversation.lastMessage = latestMessage?._id ?? null;
        conversation.lastMessageAt = latestMessage?.createdAt ?? null;

        await conversation.save({ session });
      }

      deletedMessage = message;
    });

    return deletedMessage;
  } finally {
    await session.endSession();
  }
};

/**
 * Mark a message as read by a participant.
 */
export const markMessageAsRead = async (messageId, userId) => {
  const normalizedUserId = normalizeObjectId(userId, "userId");

  await findActiveUserOrThrow(normalizedUserId);

  const session = await mongoose.startSession();

  try {
    let readMessage;

    await session.withTransaction(async () => {
      const message = await findMessageOrThrow(messageId, session);

      assertMessageNotDeleted(message);

      const conversation = await findMessageConversationOrThrow(
        message,
        session,
      );

      const participant = findParticipantOrThrow(
        conversation,
        normalizedUserId,
      );

      const alreadyRead = message.readBy.some((receipt) =>
        receipt.user.equals(normalizedUserId),
      );

      if (!alreadyRead) {
        message.readBy.push({
          user: normalizedUserId,
          readAt: new Date(),
        });

        await message.save({ session });
      }

      participant.lastReadAt = new Date();

      await conversation.save({ session });

      readMessage = message;
    });

    return readMessage;
  } finally {
    await session.endSession();
  }
};

/**
 * Mark all unread messages in a conversation as read.
 */
export const markConversationAsRead = async (conversationId, userId) => {
  const normalizedUserId = normalizeObjectId(userId, "userId");
  const normalizedConversationId = normalizeObjectId(
    conversationId,
    "conversationId",
  );

  await findActiveUserOrThrow(normalizedUserId);

  const session = await mongoose.startSession();

  try {
    let result;

    await session.withTransaction(async () => {
      const conversation = await findConversationOrThrow(
        normalizedConversationId,
        session,
      );

      const participant = findParticipantOrThrow(
        conversation,
        normalizedUserId,
      );

      const readAt = new Date();

      const unreadMessagesQuery = Message.find({
        conversation: conversation._id,
        sender: { $ne: normalizedUserId },
        deletedAt: null,
        "readBy.user": { $ne: normalizedUserId },
      }).setOptions({
        defaults: false,
      });

      const unreadMessages = await unreadMessagesQuery.session(session);

      for (const message of unreadMessages) {
        message.readBy.push({
          user: normalizedUserId,
          readAt,
        });

        await message.save({ session });
      }

      participant.lastReadAt = readAt;

      await conversation.save({ session });

      result = {
        conversationId: conversation._id,
        markedCount: unreadMessages.length,
        readAt,
      };
    });

    return result;
  } finally {
    await session.endSession();
  }
};

/*
دورة حياة الرسالة كاملة:
1. Send Message — إرسال رسالة: نص أو وسائط أو ملف، مع دعم الرد على رسالة سابقة.
2. Read Messages — قراءة الرسائل: جلب سجل المحادثة بترتيب زمني مع Pagination.
3. Edit Message — تعديل رسالة: تعديل محتوى الرسالة مع تسجيل editedAt.
4. Delete Message — حذف رسالة: حذف منطقي Soft Delete مع deletedAt وdeletedBy.
5. Read Receipts — إشعارات القراءة: تسجيل قراءة الرسائل دون تكرار المستخدم.
6. Conversation Synchronization — مزامنة المحادثة: تحديث lastMessage وlastMessageAt وحالة قراءة المشارك.
هناك قواعد مهمة سنلتزم بها: لا يمكن إرسال رسالة في محادثة مغلقة، ولا يمكن الرد على رسالة من محادثة أخرى، ولا يمكن لغير المشاركين الوصول إلى رسائل المحادثة.

قرارات التصميم
- المرسل يُسجَّل تلقائياً ضمن readBy لأنه قرأ رسالته عند إرسالها.
- حذف الرسالة منطقي، وليس حذفاً نهائياً من قاعدة البيانات.
- لا يستطيع المستخدم تعديل أو حذف رسالة مستخدم آخر.
- عند حذف آخر رسالة في المحادثة، نعيد تحديد آخر رسالة غير محذوفة وتحديث بيانات المحادثة.
- الرسائل المحذوفة لا تظهر افتراضياً في سجل المحادثة، ويمكن طلب تضمينها عبر includeDeleted: true.
*/
