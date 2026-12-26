import Conversation, {
  CONVERSATION_TYPES,
  CONVERSATION_STATUSES,
  CONVERSATION_CONTEXT_TYPES,
} from "../../models/social/conversation.model.js";

import {
  normalizeObjectId,
  findActiveUserOrThrow,
  findSocialTargetOrThrow,
} from "./social.helpers.js";

import {
  AppError,
  NotFound,
} from "../../../middlewares/errorHandling/appError.js";

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

// -----------------------------------------------------------------------------
// Helpers
// -----------------------------------------------------------------------------

const validatePagination = (page = DEFAULT_PAGE, limit = DEFAULT_LIMIT) => {
  const parsedPage = Number(page);
  const parsedLimit = Number(limit);

  if (
    !Number.isInteger(parsedPage) ||
    parsedPage < 1 ||
    !Number.isInteger(parsedLimit) ||
    parsedLimit < 1 ||
    parsedLimit > MAX_LIMIT
  ) {
    throw new AppError(
      400,
      `Invalid pagination. Page must be positive and limit must be between 1 and ${MAX_LIMIT}.`,
      "INVALID_PAGINATION",
    );
  }

  return {
    page: parsedPage,
    limit: parsedLimit,
    skip: (parsedPage - 1) * parsedLimit,
  };
};

const findConversationOrThrow = async (conversationId) => {
  const normalizedId = normalizeObjectId(conversationId, "conversationId");

  const conversation = await Conversation.findById(normalizedId);

  if (!conversation) {
    throw NotFound("Conversation not found.");
  }

  return conversation;
};

const findParticipantOrThrow = (conversation, userId) => {
  const normalizedUserId = normalizeObjectId(userId, "userId");

  const participant = conversation.participants.find((item) =>
    item.user.equals(normalizedUserId),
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

const assertGroupConversation = (conversation) => {
  if (conversation.type !== "group") {
    throw new AppError(
      400,
      "This operation is only available for group conversations.",
      "GROUP_CONVERSATION_REQUIRED",
    );
  }
};

const assertAdmin = (conversation, userId) => {
  const participant = findParticipantOrThrow(conversation, userId);

  if (participant.role !== "admin") {
    throw new AppError(
      403,
      "Only group administrators can perform this operation.",
      "CONVERSATION_ADMIN_REQUIRED",
    );
  }

  return participant;
};

const assertOpenConversation = (conversation, userId) => {
  findParticipantOrThrow(conversation, userId);
  assertConversationActive(conversation);
};

// -----------------------------------------------------------------------------
// Create Conversation
// -----------------------------------------------------------------------------

export const createConversation = async (
  creatorId,
  {
    type = "direct",
    title = "",
    participantIds = [],
    contextType,
    contextId,
  } = {},
) => {
  const normalizedCreatorId = normalizeObjectId(creatorId, "creatorId");

  if (!CONVERSATION_TYPES.includes(type)) {
    throw new AppError(
      400,
      "Invalid conversation type.",
      "INVALID_CONVERSATION_TYPE",
    );
  }

  if (!Array.isArray(participantIds)) {
    throw new AppError(
      400,
      "Participant IDs must be an array.",
      "INVALID_PARTICIPANTS",
    );
  }

  if (typeof title !== "string") {
    throw new AppError(
      400,
      "Conversation title must be a string.",
      "INVALID_CONVERSATION_TITLE",
    );
  }

  if (title.length > 120) {
    throw new AppError(
      400,
      "Conversation title cannot exceed 120 characters.",
      "INVALID_CONVERSATION_TITLE",
    );
  }

  if (
    (contextType === undefined || contextType === null) !==
    (contextId === undefined || contextId === null)
  ) {
    throw new AppError(
      400,
      "Context type and context ID must be provided together.",
      "INVALID_CONVERSATION_CONTEXT",
    );
  }

  if (
    contextType != null &&
    !CONVERSATION_CONTEXT_TYPES.includes(contextType)
  ) {
    throw new AppError(
      400,
      "Invalid conversation context type.",
      "INVALID_CONVERSATION_CONTEXT_TYPE",
    );
  }

  const normalizedParticipantIds = participantIds.map((participantId, index) =>
    normalizeObjectId(participantId, `participantIds[${index}]`),
  );

  const allParticipantIds = [normalizedCreatorId, ...normalizedParticipantIds];

  const uniqueParticipantIds = new Map(
    allParticipantIds.map((id) => [id.toString(), id]),
  );

  if (uniqueParticipantIds.size !== allParticipantIds.length) {
    throw new AppError(
      400,
      "A user cannot participate more than once in a conversation.",
      "DUPLICATE_CONVERSATION_PARTICIPANT",
    );
  }

  const participants = [...uniqueParticipantIds.values()];

  if (participants.length < 2) {
    throw new AppError(
      400,
      "A conversation must have at least two participants.",
      "INSUFFICIENT_CONVERSATION_PARTICIPANTS",
    );
  }

  if (type === "direct" && participants.length !== 2) {
    throw new AppError(
      400,
      "A direct conversation must have exactly two participants.",
      "INVALID_DIRECT_PARTICIPANTS",
    );
  }

  if (type === "group" && !title.trim()) {
    throw new AppError(
      400,
      "Group conversations must have a title.",
      "GROUP_TITLE_REQUIRED",
    );
  }

  if (type === "direct" && title.trim()) {
    throw new AppError(
      400,
      "Direct conversations cannot have a custom title.",
      "INVALID_DIRECT_TITLE",
    );
  }

  await Promise.all(
    [...uniqueParticipantIds.values()].map((id) => findActiveUserOrThrow(id)),
  );

  if (contextType && contextId) {
    const normalizedContextId = normalizeObjectId(contextId, "contextId");

    await findSocialTargetOrThrow(contextType, normalizedContextId);

    contextId = normalizedContextId;
  }

  return Conversation.create({
    createdBy: normalizedCreatorId,
    type,
    title: type === "group" ? title : "",
    participants: participants.map((userId) => ({
      user: userId,
      role: userId.equals(normalizedCreatorId) ? "admin" : "member",
    })),
    contextType: contextType ?? null,
    contextId: contextId ?? null,
  });
};

// -----------------------------------------------------------------------------
// Get Conversation By ID
// -----------------------------------------------------------------------------

export const getConversationById = async (conversationId, userId) => {
  const conversation = await findConversationOrThrow(conversationId);

  findParticipantOrThrow(conversation, userId);

  await conversation.populate([
    { path: "createdBy" },
    { path: "participants.user" },
    { path: "lastMessage" },
    { path: "contextId" },
  ]);

  return conversation;
};

// -----------------------------------------------------------------------------
// Get My Conversations
// -----------------------------------------------------------------------------

export const getMyConversations = async (
  userId,
  {
    page = DEFAULT_PAGE,
    limit = DEFAULT_LIMIT,
    status = "active",
    includeArchived = false,
    includeHidden = false,
  } = {},
) => {
  const normalizedUserId = normalizeObjectId(userId, "userId");

  const pagination = validatePagination(page, limit);

  if (!CONVERSATION_STATUSES.includes(status)) {
    throw new AppError(
      400,
      "Invalid conversation status.",
      "INVALID_CONVERSATION_STATUS",
    );
  }

  if (
    typeof includeArchived !== "boolean" ||
    typeof includeHidden !== "boolean"
  ) {
    throw new AppError(
      400,
      "Conversation visibility options must be boolean.",
      "INVALID_CONVERSATION_OPTIONS",
    );
  }

  const participantFilter = {
    user: normalizedUserId,
  };

  if (!includeArchived) {
    participantFilter.isArchived = false;
  }

  if (!includeHidden) {
    participantFilter.isHidden = false;
  }

  const filter = {
    status,
    participants: {
      $elemMatch: participantFilter,
    },
  };

  const [conversations, total] = await Promise.all([
    Conversation.find(filter)
      .populate("participants.user")
      .populate("lastMessage")
      .populate("contextId")
      .sort({ lastMessageAt: -1, updatedAt: -1, _id: -1 })
      .skip(pagination.skip)
      .limit(pagination.limit),

    Conversation.countDocuments(filter),
  ]);

  return {
    conversations,
    pagination: {
      page: pagination.page,
      limit: pagination.limit,
      total,
      pages: Math.ceil(total / pagination.limit),
    },
  };
};

// -----------------------------------------------------------------------------
// Update Conversation
// -----------------------------------------------------------------------------

export const updateConversation = async (
  conversationId,
  userId,
  { title } = {},
) => {
  const conversation = await findConversationOrThrow(conversationId);

  assertOpenConversation(conversation, userId);
  assertGroupConversation(conversation);
  assertAdmin(conversation, userId);

  if (title === undefined) {
    throw new AppError(
      400,
      "Conversation title is required.",
      "CONVERSATION_TITLE_REQUIRED",
    );
  }

  if (typeof title !== "string" || !title.trim()) {
    throw new AppError(
      400,
      "Group conversations must have a valid title.",
      "INVALID_CONVERSATION_TITLE",
    );
  }

  if (title.trim().length > 120) {
    throw new AppError(
      400,
      "Conversation title cannot exceed 120 characters.",
      "INVALID_CONVERSATION_TITLE",
    );
  }

  conversation.title = title.trim();

  await conversation.save();

  return conversation;
};

// -----------------------------------------------------------------------------
// Add Participants
// -----------------------------------------------------------------------------

export const addParticipants = async (
  conversationId,
  adminId,
  participantIds = [],
) => {
  const conversation = await findConversationOrThrow(conversationId);

  assertOpenConversation(conversation, adminId);
  assertGroupConversation(conversation);
  assertAdmin(conversation, adminId);

  if (!Array.isArray(participantIds) || !participantIds.length) {
    throw new AppError(
      400,
      "At least one participant ID is required.",
      "INVALID_PARTICIPANTS",
    );
  }

  const normalizedIds = participantIds.map((id, index) =>
    normalizeObjectId(id, `participantIds[${index}]`),
  );

  const uniqueIds = new Map(normalizedIds.map((id) => [id.toString(), id]));

  if (uniqueIds.size !== normalizedIds.length) {
    throw new AppError(
      400,
      "Duplicate participant IDs are not allowed.",
      "DUPLICATE_CONVERSATION_PARTICIPANT",
    );
  }

  const existingIds = new Set(
    conversation.participants.map((item) => item.user.toString()),
  );

  for (const id of uniqueIds.values()) {
    if (existingIds.has(id.toString())) {
      throw new AppError(
        409,
        "This user is already a conversation participant.",
        "PARTICIPANT_ALREADY_EXISTS",
      );
    }
  }

  await Promise.all(
    [...uniqueIds.values()].map((id) => findActiveUserOrThrow(id)),
  );

  conversation.participants.push(
    ...[...uniqueIds.values()].map((user) => ({
      user,
      role: "member",
    })),
  );

  await conversation.save();

  return conversation;
};

// -----------------------------------------------------------------------------
// Remove Participant
// -----------------------------------------------------------------------------

export const removeParticipant = async (
  conversationId,
  adminId,
  participantId,
) => {
  const conversation = await findConversationOrThrow(conversationId);

  assertOpenConversation(conversation, adminId);
  assertGroupConversation(conversation);
  assertAdmin(conversation, adminId);

  const normalizedParticipantId = normalizeObjectId(
    participantId,
    "participantId",
  );

  const participant = findParticipantOrThrow(
    conversation,
    normalizedParticipantId,
  );

  if (
    participant.role === "admin" &&
    conversation.participants.filter((item) => item.role === "admin").length ===
      1
  ) {
    throw new AppError(
      400,
      "The last group administrator cannot be removed.",
      "LAST_GROUP_ADMIN",
    );
  }

  if (conversation.participants.length <= 2) {
    throw new AppError(
      400,
      "A conversation must have at least two participants.",
      "INSUFFICIENT_CONVERSATION_PARTICIPANTS",
    );
  }

  conversation.participants = conversation.participants.filter(
    (item) => !item.user.equals(normalizedParticipantId),
  );

  await conversation.save();

  return conversation;
};

// -----------------------------------------------------------------------------
// Update Participant Settings
// -----------------------------------------------------------------------------

export const updateParticipantSettings = async (
  conversationId,
  userId,
  { isMuted, isArchived, isHidden } = {},
) => {
  const conversation = await findConversationOrThrow(conversationId);

  const participant = findParticipantOrThrow(conversation, userId);

  const updates = {
    isMuted,
    isArchived,
    isHidden,
  };

  const providedFields = Object.entries(updates).filter(
    ([, value]) => value !== undefined,
  );

  if (!providedFields.length) {
    throw new AppError(
      400,
      "At least one participant setting must be provided.",
      "EMPTY_PARTICIPANT_SETTINGS",
    );
  }

  for (const [field, value] of providedFields) {
    if (typeof value !== "boolean") {
      throw new AppError(
        400,
        `${field} must be a boolean.`,
        "INVALID_PARTICIPANT_SETTING",
      );
    }

    participant[field] = value;
  }

  await conversation.save();

  return conversation;
};

// -----------------------------------------------------------------------------
// Close Conversation
// -----------------------------------------------------------------------------

export const closeConversation = async (conversationId, userId) => {
  const conversation = await findConversationOrThrow(conversationId);

  assertOpenConversation(conversation, userId);

  if (conversation.type === "group") {
    assertAdmin(conversation, userId);
  }

  const normalizedUserId = normalizeObjectId(userId, "userId");

  conversation.status = "closed";
  conversation.closedAt = new Date();
  conversation.closedBy = normalizedUserId;

  await conversation.save();

  return conversation;
};

// -----------------------------------------------------------------------------
// Reopen Conversation
// -----------------------------------------------------------------------------

export const reopenConversation = async (conversationId, userId) => {
  const conversation = await findConversationOrThrow(conversationId);

  findParticipantOrThrow(conversation, userId);

  if (conversation.status !== "closed") {
    throw new AppError(
      400,
      "Only closed conversations can be reopened.",
      "CONVERSATION_NOT_CLOSED",
    );
  }

  if (conversation.type === "group" && !assertAdmin(conversation, userId)) {
    throw new AppError(
      403,
      "Only group administrators can reopen this conversation.",
      "CONVERSATION_ADMIN_REQUIRED",
    );
  }

  conversation.status = "active";
  conversation.closedAt = null;
  conversation.closedBy = null;

  await conversation.save();

  return conversation;
};

/*
العمليات التي ستوفرها الخدمة
Function	المسؤولية
createConversation	إنشاء محادثة مباشرة أو مجموعة
getConversationById	جلب محادثة
getMyConversations	قائمة محادثات المستخدم
updateConversation	تعديل عنوان المجموعة
addParticipants	إضافة أعضاء إلى مجموعة
removeParticipant	إزالة عضو من مجموعة
updateParticipantSettings	تعديل الكتم والأرشفة والإخفاء
closeConversation	إغلاق المحادثة
reopenConversation	إعادة فتح المحادثة

قرارات الصلاحيات:
- المحادثة المباشرة تضم مستخدمين اثنين فقط، ولا يمكن إضافة أعضاء إليها.
- إدارة أعضاء المجموعة وعنوانها وإغلاقها من صلاحيات المشرف admin.
- كل مشارك يستطيع تعديل إعداداته الشخصية فقط.
- لا يمكن حذف آخر مشرف من المجموعة.
- لا يمكن أن يقل عدد المشاركين عن اثنين.
ملاحظة تصميمية: الـ Schema الحالي لا يحتوي على فهرس فريد يمنع إنشاء محادثتين مباشرتين متطابقتين. لن أدّعي أن فحصاً مسبقاً داخل الخدمة وحده يحل مشكلة التكرار تحت الطلبات المتزامنة؛ يمكننا إضافة حماية مناسبة عند مراجعة تصميم الفهارس لاحقاً.
*/
