
import { beforeEach, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  findById: vi.fn(),
  find: vi.fn(),
  countDocuments: vi.fn(),

  normalizeObjectId: vi.fn(),
  findActiveUserOrThrow: vi.fn(),
  findSocialTargetOrThrow: vi.fn(),
}));

vi.mock("../../models/social/conversation.model.js", () => ({
  default: {
    create: mocks.create,
    findById: mocks.findById,
    find: mocks.find,
    countDocuments: mocks.countDocuments,
  },

  CONVERSATION_TYPES: ["direct", "group"],
  CONVERSATION_STATUSES: ["active", "closed"],
  CONVERSATION_CONTEXT_TYPES: ["Property", "Service", "Post"],
}));

vi.mock("./social.helpers.js", () => ({
  normalizeObjectId: mocks.normalizeObjectId,
  findActiveUserOrThrow: mocks.findActiveUserOrThrow,
  findSocialTargetOrThrow: mocks.findSocialTargetOrThrow,
}));

import {
  createConversation,
  getConversationById,
  getMyConversations,
  updateConversation,
  addParticipants,
  removeParticipant,
  updateParticipantSettings,
  closeConversation,
  reopenConversation,
} from "./conversation.service.js";

// -----------------------------------------------------------------------------
// Test Helpers
// -----------------------------------------------------------------------------

const createId = () => new mongoose.Types.ObjectId();

const createQuery = (result) => ({
  populate: vi.fn().mockReturnThis(),
  sort: vi.fn().mockReturnThis(),
  skip: vi.fn().mockReturnThis(),
  limit: vi.fn().mockReturnThis(),

  then(resolve, reject) {
    return Promise.resolve(result).then(resolve, reject);
  },
});

const createParticipant = (user = createId(), overrides = {}) => ({
  user,
  role: "member",
  joinedAt: new Date(),
  lastReadAt: null,
  isMuted: false,
  isArchived: false,
  isHidden: false,
  ...overrides,
});

const createConversationDocument = (overrides = {}) => {
  const creatorId = createId();
  const secondUserId = createId();

  return {
    _id: createId(),
    createdBy: creatorId,
    type: "direct",
    title: "",
    participants: [
      createParticipant(creatorId, { role: "admin" }),
      createParticipant(secondUserId),
    ],
    contextType: null,
    contextId: null,
    lastMessage: null,
    lastMessageAt: null,
    status: "active",
    closedAt: null,
    closedBy: null,

    save: vi.fn().mockResolvedValue(undefined),
    populate: vi.fn().mockResolvedValue(undefined),

    ...overrides,
  };
};

const expectAppError = async (promise, status, code) => {
  await expect(promise).rejects.toMatchObject({
    statusCode: status,
    code,
  });
};

const mockConversation = (conversation) => {
  mocks.findById.mockReturnValueOnce(
    createQuery(conversation)
  );

  return conversation;
};

const mockGroupConversation = (overrides = {}) => {
  const creatorId = createId();
  const secondUserId = createId();
  const thirdUserId = createId();

  return createConversationDocument({
    createdBy: creatorId,
    type: "group",
    title: "Project Team",
    participants: [
      createParticipant(creatorId, { role: "admin" }),
      createParticipant(secondUserId),
      createParticipant(thirdUserId),
    ],
    ...overrides,
  });
};

const mockFindQuery = (result = []) => {
  const query = createQuery(result);
  mocks.find.mockReturnValueOnce(query);
  return query;
};

// -----------------------------------------------------------------------------
// Conversation Service
// -----------------------------------------------------------------------------

describe("Conversation Service", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.normalizeObjectId.mockImplementation(
      (value) => new mongoose.Types.ObjectId(value)
    );

    mocks.findActiveUserOrThrow.mockResolvedValue({
      _id: createId(),
    });

    mocks.findSocialTargetOrThrow.mockResolvedValue({
      _id: createId(),
    });

    mocks.create.mockImplementation(async (data) => ({
      _id: createId(),
      ...data,
    }));

    mocks.findById.mockImplementation(() =>
      createQuery(createConversationDocument())
    );

    mocks.find.mockImplementation(() =>
      createQuery([])
    );

    mocks.countDocuments.mockResolvedValue(0);
  });

  // ---------------------------------------------------------------------------
  // createConversation
  // ---------------------------------------------------------------------------

  describe("createConversation", () => {
    it("should create a valid direct conversation", async () => {
      const creatorId = createId();
      const participantId = createId();

      const result = await createConversation(creatorId, {
        participantIds: [participantId],
      });

      expect(result.type).toBe("direct");
      expect(result.createdBy).toEqual(creatorId);
      expect(result.participants).toHaveLength(2);
      expect(result.participants[0].role).toBe("admin");
      expect(result.participants[1].role).toBe("member");

      expect(mocks.create).toHaveBeenCalledTimes(1);
    });

    it("should create a group conversation", async () => {
      const creatorId = createId();

      const result = await createConversation(creatorId, {
        type: "group",
        title: "Development Team",
        participantIds: [createId(), createId()],
      });

      expect(result.type).toBe("group");
      expect(result.title).toBe("Development Team");
      expect(result.participants).toHaveLength(3);
    });

    it("should use direct type by default", async () => {
      const result = await createConversation(createId(), {
        participantIds: [createId()],
      });

      expect(result.type).toBe("direct");
    });

    it("should assign creator as group administrator", async () => {
      const creatorId = createId();

      const result = await createConversation(creatorId, {
        type: "group",
        title: "Team",
        participantIds: [createId()],
      });

      expect(
        result.participants.find(
          (item) => item.user.equals(creatorId)
        ).role
      ).toBe("admin");
    });

    it("should assign other participants as members", async () => {
      const participantId = createId();

      const result = await createConversation(createId(), {
        participantIds: [participantId],
      });

      const participant = result.participants.find(
        (item) => item.user.equals(participantId)
      );

      expect(participant.role).toBe("member");
    });

    it("should validate the creator is active", async () => {
      const creatorId = createId();

      await createConversation(creatorId, {
        participantIds: [createId()],
      });

      expect(mocks.findActiveUserOrThrow).toHaveBeenCalledWith(
        expect.any(mongoose.Types.ObjectId)
      );
    });

    it("should validate all participants are active", async () => {
      const creatorId = createId();
      const firstParticipant = createId();
      const secondParticipant = createId();

      await createConversation(creatorId, {
        type: "group",
        title: "Team",
        participantIds: [firstParticipant, secondParticipant],
      });

      expect(mocks.findActiveUserOrThrow).toHaveBeenCalledTimes(3);
    });

    it("should reject an invalid conversation type", async () => {
      await expectAppError(
        createConversation(createId(), {
          type: "channel",
          participantIds: [createId()],
        }),
        400,
        "INVALID_CONVERSATION_TYPE"
      );

      expect(mocks.create).not.toHaveBeenCalled();
    });

    it("should reject participant IDs that are not an array", async () => {
      await expectAppError(
        createConversation(createId(), {
          participantIds: createId(),
        }),
        400,
        "INVALID_PARTICIPANTS"
      );
    });

    it("should reject conversations with fewer than two participants", async () => {
      await expectAppError(
        createConversation(createId()),
        400,
        "INSUFFICIENT_CONVERSATION_PARTICIPANTS"
      );

      expect(mocks.create).not.toHaveBeenCalled();
    });

    it("should reject duplicate participants", async () => {
      const participantId = createId();

      await expectAppError(
        createConversation(createId(), {
          participantIds: [participantId, participantId],
        }),
        400,
        "DUPLICATE_CONVERSATION_PARTICIPANT"
      );

      expect(mocks.create).not.toHaveBeenCalled();
    });

    it("should reject the creator appearing again in participant IDs", async () => {
      const creatorId = createId();

      await expectAppError(
        createConversation(creatorId, {
          participantIds: [creatorId],
        }),
        400,
        "DUPLICATE_CONVERSATION_PARTICIPANT"
      );
    });

    it("should reject direct conversations with more than two participants", async () => {
      await expectAppError(
        createConversation(createId(), {
          participantIds: [createId(), createId()],
        }),
        400,
        "INVALID_DIRECT_PARTICIPANTS"
      );

      expect(mocks.create).not.toHaveBeenCalled();
    });

    it("should reject group conversations without a title", async () => {
      await expectAppError(
        createConversation(createId(), {
          type: "group",
          participantIds: [createId()],
        }),
        400,
        "GROUP_TITLE_REQUIRED"
      );
    });

    it("should reject empty group titles", async () => {
      await expectAppError(
        createConversation(createId(), {
          type: "group",
          title: "   ",
          participantIds: [createId()],
        }),
        400,
        "GROUP_TITLE_REQUIRED"
      );
    });

    it("should reject non-string titles", async () => {
      await expectAppError(
        createConversation(createId(), {
          type: "group",
          title: 123,
          participantIds: [createId()],
        }),
        400,
        "INVALID_CONVERSATION_TITLE"
      );
    });

    it("should reject titles longer than 120 characters", async () => {
      await expectAppError(
        createConversation(createId(), {
          type: "group",
          title: "a".repeat(121),
          participantIds: [createId()],
        }),
        400,
        "INVALID_CONVERSATION_TITLE"
      );
    });

    it("should reject custom titles for direct conversations", async () => {
      await expectAppError(
        createConversation(createId(), {
          title: "Custom title",
          participantIds: [createId()],
        }),
        400,
        "INVALID_DIRECT_TITLE"
      );
    });

    it("should trim group titles through the model", async () => {
      await createConversation(createId(), {
        type: "group",
        title: "  Team  ",
        participantIds: [createId()],
      });

      expect(mocks.create).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "  Team  ",
        })
      );
    });

    it("should reject context type without context ID", async () => {
      await expectAppError(
        createConversation(createId(), {
          participantIds: [createId()],
          contextType: "Property",
        }),
        400,
        "INVALID_CONVERSATION_CONTEXT"
      );
    });

    it("should reject context ID without context type", async () => {
      await expectAppError(
        createConversation(createId(), {
          participantIds: [createId()],
          contextId: createId(),
        }),
        400,
        "INVALID_CONVERSATION_CONTEXT"
      );
    });

    it("should reject an invalid context type", async () => {
      await expectAppError(
        createConversation(createId(), {
          participantIds: [createId()],
          contextType: "Comment",
          contextId: createId(),
        }),
        400,
        "INVALID_CONVERSATION_CONTEXT_TYPE"
      );
    });

    it.each(["Property", "Service", "Post"])(
      "should support %s context",
      async (contextType) => {
        const contextId = createId();

        await createConversation(createId(), {
          participantIds: [createId()],
          contextType,
          contextId,
        });

        expect(mocks.findSocialTargetOrThrow).toHaveBeenCalledWith(
          contextType,
          expect.any(mongoose.Types.ObjectId)
        );
      }
    );

    it("should create a conversation without context by default", async () => {
      const result = await createConversation(createId(), {
        participantIds: [createId()],
      });

      expect(result.contextType).toBeNull();
      expect(result.contextId).toBeNull();
      expect(mocks.findSocialTargetOrThrow).not.toHaveBeenCalled();
    });

    it("should reject when a participant is not active", async () => {
      mocks.findActiveUserOrThrow.mockRejectedValueOnce(
        new Error("Inactive user")
      );

      await expect(
        createConversation(createId(), {
          participantIds: [createId()],
        })
      ).rejects.toThrow("Inactive user");

      expect(mocks.create).not.toHaveBeenCalled();
    });

    it("should reject when the context resource does not exist", async () => {
      mocks.findSocialTargetOrThrow.mockRejectedValueOnce(
        new Error("Context not found")
      );

      await expect(
        createConversation(createId(), {
          participantIds: [createId()],
          contextType: "Property",
          contextId: createId(),
        })
      ).rejects.toThrow("Context not found");

      expect(mocks.create).not.toHaveBeenCalled();
    });
  });

  // ---------------------------------------------------------------------------
  // getConversationById
  // ---------------------------------------------------------------------------

  describe("getConversationById", () => {
    it("should retrieve a conversation for its participant", async () => {
      const conversation = createConversationDocument();

      mockConversation(conversation);

      const result = await getConversationById(
        conversation._id,
        conversation.createdBy
      );

      expect(result).toBe(conversation);
      expect(conversation.populate).toHaveBeenCalledWith([
        { path: "createdBy" },
        { path: "participants.user" },
        { path: "lastMessage" },
        { path: "contextId" },
      ]);
    });

    it("should reject users who are not participants", async () => {
      const conversation = mockConversation(
        createConversationDocument()
      );

      await expectAppError(
        getConversationById(
          conversation._id,
          createId()
        ),
        403,
        "NOT_CONVERSATION_PARTICIPANT"
      );

      expect(conversation.populate).not.toHaveBeenCalled();
    });

    it("should reject non-existing conversations", async () => {
      mocks.findById.mockReturnValueOnce(createQuery(null));

      await expect(
        getConversationById(createId(), createId())
      ).rejects.toMatchObject({
        statusCode: 404,
      });
    });
  });

  // ---------------------------------------------------------------------------
  // getMyConversations
  // ---------------------------------------------------------------------------

  describe("getMyConversations", () => {
    it("should retrieve the user's active conversations", async () => {
      const userId = createId();
      const conversations = [createConversationDocument()];

      mockFindQuery(conversations);
      mocks.countDocuments.mockResolvedValueOnce(1);

      const result = await getMyConversations(userId);

      expect(result.conversations).toBe(conversations);
      expect(result.pagination).toEqual({
        page: 1,
        limit: 20,
        total: 1,
        pages: 1,
      });

      expect(mocks.find).toHaveBeenCalledWith({
        status: "active",
        participants: {
          $elemMatch: {
            user: expect.any(mongoose.Types.ObjectId),
            isArchived: false,
            isHidden: false,
          },
        },
      });
    });

    it("should populate participant users, last message, and context", async () => {
      const query = mockFindQuery([]);

      await getMyConversations(createId());

      expect(query.populate).toHaveBeenCalledWith(
        "participants.user"
      );
      expect(query.populate).toHaveBeenCalledWith("lastMessage");
      expect(query.populate).toHaveBeenCalledWith("contextId");
    });

    it("should support closed conversation filtering", async () => {
      await getMyConversations(createId(), {
        status: "closed",
      });

      expect(mocks.find).toHaveBeenCalledWith(
        expect.objectContaining({
          status: "closed",
        })
      );
    });

    it("should reject invalid status", async () => {
      await expectAppError(
        getMyConversations(createId(), {
          status: "pending",
        }),
        400,
        "INVALID_CONVERSATION_STATUS"
      );

      expect(mocks.find).not.toHaveBeenCalled();
    });

    it("should include archived conversations when requested", async () => {
      await getMyConversations(createId(), {
        includeArchived: true,
      });

      const filter = mocks.find.mock.calls[0][0];

      expect(filter.participants.$elemMatch).not.toHaveProperty(
        "isArchived"
      );
    });

    it("should include hidden conversations when requested", async () => {
      await getMyConversations(createId(), {
        includeHidden: true,
      });

      const filter = mocks.find.mock.calls[0][0];

      expect(filter.participants.$elemMatch).not.toHaveProperty(
        "isHidden"
      );
    });

    it("should include archived and hidden conversations together", async () => {
      await getMyConversations(createId(), {
        includeArchived: true,
        includeHidden: true,
      });

      expect(mocks.find).toHaveBeenCalledWith({
        status: "active",
        participants: {
          $elemMatch: {
            user: expect.any(mongoose.Types.ObjectId),
          },
        },
      });
    });

    it("should reject non-boolean visibility options", async () => {
      await expectAppError(
        getMyConversations(createId(), {
          includeArchived: "true",
        }),
        400,
        "INVALID_CONVERSATION_OPTIONS"
      );
    });

    it("should support pagination", async () => {
      const query = mockFindQuery([]);

      await getMyConversations(createId(), {
        page: 2,
        limit: 10,
      });

      expect(query.skip).toHaveBeenCalledWith(10);
      expect(query.limit).toHaveBeenCalledWith(10);
    });

    it("should reject invalid pagination", async () => {
      await expectAppError(
        getMyConversations(createId(), {
          page: 0,
        }),
        400,
        "INVALID_PAGINATION"
      );

      expect(mocks.find).not.toHaveBeenCalled();
    });

    it("should return zero pages when no conversations exist", async () => {
      mocks.countDocuments.mockResolvedValueOnce(0);

      const result = await getMyConversations(createId());

      expect(result.pagination.pages).toBe(0);
    });
  });

  // ---------------------------------------------------------------------------
  // updateConversation
  // ---------------------------------------------------------------------------

  describe("updateConversation", () => {
    it("should update a group title by an administrator", async () => {
      const conversation = mockConversation(
        mockGroupConversation()
      );

      const result = await updateConversation(
        conversation._id,
        conversation.createdBy,
        { title: "Updated Team" }
      );

      expect(result.title).toBe("Updated Team");
      expect(conversation.save).toHaveBeenCalledTimes(1);
    });

    it("should trim the updated title", async () => {
      const conversation = mockConversation(
        mockGroupConversation()
      );

      await updateConversation(
        conversation._id,
        conversation.createdBy,
        { title: "  Updated Team  " }
      );

      expect(conversation.title).toBe("Updated Team");
    });

    it("should reject updates by a non-administrator", async () => {
      const conversation = mockConversation(
        mockGroupConversation()
      );

      const member = conversation.participants[1];

      await expectAppError(
        updateConversation(
          conversation._id,
          member.user,
          { title: "Updated Team" }
        ),
        403,
        "CONVERSATION_ADMIN_REQUIRED"
      );

      expect(conversation.save).not.toHaveBeenCalled();
    });

    it("should reject users who are not participants", async () => {
      const conversation = mockConversation(
        mockGroupConversation()
      );

      await expectAppError(
        updateConversation(
          conversation._id,
          createId(),
          { title: "Updated Team" }
        ),
        403,
        "NOT_CONVERSATION_PARTICIPANT"
      );
    });

    it("should reject updating direct conversations", async () => {
      const conversation = mockConversation(
        createConversationDocument()
      );

      await expectAppError(
        updateConversation(
          conversation._id,
          conversation.createdBy,
          { title: "Updated" }
        ),
        400,
        "GROUP_CONVERSATION_REQUIRED"
      );
    });

    it("should reject closed conversations", async () => {
      const conversation = mockConversation(
        mockGroupConversation({
          status: "closed",
          closedAt: new Date(),
          closedBy: createId(),
        })
      );

      await expectAppError(
        updateConversation(
          conversation._id,
          conversation.createdBy,
          { title: "Updated" }
        ),
        400,
        "CONVERSATION_CLOSED"
      );
    });

    it("should reject missing title", async () => {
      const conversation = mockConversation(
        mockGroupConversation()
      );

      await expectAppError(
        updateConversation(
          conversation._id,
          conversation.createdBy,
          {}
        ),
        400,
        "CONVERSATION_TITLE_REQUIRED"
      );
    });

    it("should reject empty title", async () => {
      const conversation = mockConversation(
        mockGroupConversation()
      );

      await expectAppError(
        updateConversation(
          conversation._id,
          conversation.createdBy,
          { title: "   " }
        ),
        400,
        "INVALID_CONVERSATION_TITLE"
      );
    });

    it("should reject titles longer than 120 characters", async () => {
      const conversation = mockConversation(
        mockGroupConversation()
      );

      await expectAppError(
        updateConversation(
          conversation._id,
          conversation.createdBy,
          { title: "a".repeat(121) }
        ),
        400,
        "INVALID_CONVERSATION_TITLE"
      );
    });
  });

  // ---------------------------------------------------------------------------
  // addParticipants
  // ---------------------------------------------------------------------------

  describe("addParticipants", () => {
    it("should add a participant to a group", async () => {
      const conversation = mockConversation(
        mockGroupConversation()
      );

      const newUserId = createId();

      const result = await addParticipants(
        conversation._id,
        conversation.createdBy,
        [newUserId]
      );

      expect(result.participants).toHaveLength(4);

      const addedParticipant = result.participants.find(
        (item) => item.user.equals(newUserId)
      );

      expect(addedParticipant.role).toBe("member");
      expect(conversation.save).toHaveBeenCalledTimes(1);
    });

    it("should add multiple participants", async () => {
      const conversation = mockConversation(
        mockGroupConversation()
      );

      const newUsers = [createId(), createId()];

      await addParticipants(
        conversation._id,
        conversation.createdBy,
        newUsers
      );

      expect(conversation.participants).toHaveLength(5);
      expect(mocks.findActiveUserOrThrow).toHaveBeenCalledTimes(2);
    });

    it("should validate new participants are active", async () => {
      const conversation = mockConversation(
        mockGroupConversation()
      );

      await addParticipants(
        conversation._id,
        conversation.createdBy,
        [createId()]
      );

      expect(mocks.findActiveUserOrThrow).toHaveBeenCalledTimes(1);
    });

    it("should reject adding participants by a non-admin", async () => {
      const conversation = mockConversation(
        mockGroupConversation()
      );

      await expectAppError(
        addParticipants(
          conversation._id,
          conversation.participants[1].user,
          [createId()]
        ),
        403,
        "CONVERSATION_ADMIN_REQUIRED"
      );

      expect(conversation.save).not.toHaveBeenCalled();
    });

    it("should reject adding participants to direct conversations", async () => {
      const conversation = mockConversation(
        createConversationDocument()
      );

      await expectAppError(
        addParticipants(
          conversation._id,
          conversation.createdBy,
          [createId()]
        ),
        400,
        "GROUP_CONVERSATION_REQUIRED"
      );
    });

    it("should reject adding participants to closed groups", async () => {
      const conversation = mockConversation(
        mockGroupConversation({
          status: "closed",
          closedAt: new Date(),
          closedBy: createId(),
        })
      );

      await expectAppError(
        addParticipants(
          conversation._id,
          conversation.createdBy,
          [createId()]
        ),
        400,
        "CONVERSATION_CLOSED"
      );
    });

    it("should reject an empty participant list", async () => {
      const conversation = mockConversation(
        mockGroupConversation()
      );

      await expectAppError(
        addParticipants(
          conversation._id,
          conversation.createdBy,
          []
        ),
        400,
        "INVALID_PARTICIPANTS"
      );
    });

    it("should reject a non-array participant list", async () => {
      const conversation = mockConversation(
        mockGroupConversation()
      );

      await expectAppError(
        addParticipants(
          conversation._id,
          conversation.createdBy,
          createId()
        ),
        400,
        "INVALID_PARTICIPANTS"
      );
    });

    it("should reject duplicate IDs in the same request", async () => {
      const conversation = mockConversation(
        mockGroupConversation()
      );

      const userId = createId();

      await expectAppError(
        addParticipants(
          conversation._id,
          conversation.createdBy,
          [userId, userId]
        ),
        400,
        "DUPLICATE_CONVERSATION_PARTICIPANT"
      );

      expect(conversation.save).not.toHaveBeenCalled();
    });

    it("should reject users who are already participants", async () => {
      const conversation = mockConversation(
        mockGroupConversation()
      );

      const existingUser = conversation.participants[1].user;

      await expectAppError(
        addParticipants(
          conversation._id,
          conversation.createdBy,
          [existingUser]
        ),
        409,
        "PARTICIPANT_ALREADY_EXISTS"
      );

      expect(conversation.save).not.toHaveBeenCalled();
    });

    it("should reject when a new participant is inactive", async () => {
      const conversation = mockConversation(
        mockGroupConversation()
      );

      mocks.findActiveUserOrThrow.mockRejectedValueOnce(
        new Error("Inactive user")
      );

      await expect(
        addParticipants(
          conversation._id,
          conversation.createdBy,
          [createId()]
        )
      ).rejects.toThrow("Inactive user");

      expect(conversation.save).not.toHaveBeenCalled();
    });
  });

  // ---------------------------------------------------------------------------
  // removeParticipant
  // ---------------------------------------------------------------------------

  describe("removeParticipant", () => {
    it("should remove a member from a group", async () => {
      const conversation = mockConversation(
        mockGroupConversation()
      );

      const memberId = conversation.participants[1].user;

      const result = await removeParticipant(
        conversation._id,
        conversation.createdBy,
        memberId
      );

      expect(result.participants).toHaveLength(2);
      expect(
        result.participants.some((item) =>
          item.user.equals(memberId)
        )
      ).toBe(false);

      expect(conversation.save).toHaveBeenCalledTimes(1);
    });

    it("should allow an administrator to remove themselves if another admin remains", async () => {
      const conversation = mockGroupConversation();

      conversation.participants[1].role = "admin";

      mockConversation(conversation);

      await removeParticipant(
        conversation._id,
        conversation.createdBy,
        conversation.createdBy
      );

      expect(conversation.participants).toHaveLength(2);
      expect(conversation.save).toHaveBeenCalledTimes(1);
    });

    it("should reject removal by a non-admin", async () => {
      const conversation = mockConversation(
        mockGroupConversation()
      );

      await expectAppError(
        removeParticipant(
          conversation._id,
          conversation.participants[1].user,
          conversation.participants[2].user
        ),
        403,
        "CONVERSATION_ADMIN_REQUIRED"
      );
    });

    it("should reject removing participants from direct conversations", async () => {
      const conversation = mockConversation(
        createConversationDocument()
      );

      await expectAppError(
        removeParticipant(
          conversation._id,
          conversation.createdBy,
          conversation.participants[1].user
        ),
        400,
        "GROUP_CONVERSATION_REQUIRED"
      );
    });

    it("should reject removing the last group administrator", async () => {
      const conversation = mockConversation(
        mockGroupConversation()
      );

      await expectAppError(
        removeParticipant(
          conversation._id,
          conversation.createdBy,
          conversation.createdBy
        ),
        400,
        "LAST_GROUP_ADMIN"
      );

      expect(conversation.save).not.toHaveBeenCalled();
    });

    it("should reject removing a participant when only two remain", async () => {
      const conversation = mockConversation(
        mockGroupConversation({
          participants: undefined,
        })
      );

      conversation.participants = [
        createParticipant(conversation.createdBy, {
          role: "admin",
        }),
        createParticipant(),
      ];

      await expectAppError(
        removeParticipant(
          conversation._id,
          conversation.createdBy,
          conversation.participants[1].user
        ),
        400,
        "INSUFFICIENT_CONVERSATION_PARTICIPANTS"
      );

      expect(conversation.save).not.toHaveBeenCalled();
    });

    it("should reject removing a non-participant", async () => {
      const conversation = mockConversation(
        mockGroupConversation()
      );

      await expectAppError(
        removeParticipant(
          conversation._id,
          conversation.createdBy,
          createId()
        ),
        403,
        "NOT_CONVERSATION_PARTICIPANT"
      );
    });

    it("should reject removal from a closed group", async () => {
      const conversation = mockConversation(
        mockGroupConversation({
          status: "closed",
          closedAt: new Date(),
          closedBy: createId(),
        })
      );

      await expectAppError(
        removeParticipant(
          conversation._id,
          conversation.createdBy,
          conversation.participants[1].user
        ),
        400,
        "CONVERSATION_CLOSED"
      );
    });
  });

  // ---------------------------------------------------------------------------
  // updateParticipantSettings
  // ---------------------------------------------------------------------------

  describe("updateParticipantSettings", () => {
    it("should mute a participant's conversation", async () => {
      const conversation = mockConversation(
        createConversationDocument()
      );

      const userId = conversation.participants[1].user;

      await updateParticipantSettings(
        conversation._id,
        userId,
        { isMuted: true }
      );

      expect(
        conversation.participants[1].isMuted
      ).toBe(true);

      expect(conversation.save).toHaveBeenCalledTimes(1);
    });

    it("should archive a participant's conversation", async () => {
      const conversation = mockConversation(
        createConversationDocument()
      );

      const userId = conversation.participants[1].user;

      await updateParticipantSettings(
        conversation._id,
        userId,
        { isArchived: true }
      );

      expect(
        conversation.participants[1].isArchived
      ).toBe(true);
    });

    it("should hide a participant's conversation", async () => {
      const conversation = mockConversation(
        createConversationDocument()
      );

      const userId = conversation.participants[1].user;

      await updateParticipantSettings(
        conversation._id,
        userId,
        { isHidden: true }
      );

      expect(
        conversation.participants[1].isHidden
      ).toBe(true);
    });

    it("should update multiple settings together", async () => {
      const conversation = mockConversation(
        createConversationDocument()
      );

      const userId = conversation.participants[1].user;

      await updateParticipantSettings(
        conversation._id,
        userId,
        {
          isMuted: true,
          isArchived: true,
          isHidden: true,
        }
      );

      const participant = conversation.participants[1];

      expect(participant.isMuted).toBe(true);
      expect(participant.isArchived).toBe(true);
      expect(participant.isHidden).toBe(true);
    });

    it("should allow a participant to unmute a conversation", async () => {
      const conversation = mockConversation(
        createConversationDocument()
      );

      const userId = conversation.participants[1].user;
      conversation.participants[1].isMuted = true;

      await updateParticipantSettings(
        conversation._id,
        userId,
        { isMuted: false }
      );

      expect(
        conversation.participants[1].isMuted
      ).toBe(false);
    });

    it("should reject users who are not participants", async () => {
      const conversation = mockConversation(
        createConversationDocument()
      );

      await expectAppError(
        updateParticipantSettings(
          conversation._id,
          createId(),
          { isMuted: true }
        ),
        403,
        "NOT_CONVERSATION_PARTICIPANT"
      );

      expect(conversation.save).not.toHaveBeenCalled();
    });

    it("should reject empty settings", async () => {
      const conversation = mockConversation(
        createConversationDocument()
      );

      await expectAppError(
        updateParticipantSettings(
          conversation._id,
          conversation.createdBy,
          {}
        ),
        400,
        "EMPTY_PARTICIPANT_SETTINGS"
      );
    });

    it.each([
      ["isMuted", "true"],
      ["isArchived", 1],
      ["isHidden", null],
    ])(
      "should reject invalid %s value",
      async (field, value) => {
        const conversation = mockConversation(
          createConversationDocument()
        );

        await expectAppError(
          updateParticipantSettings(
            conversation._id,
            conversation.createdBy,
            { [field]: value }
          ),
          400,
          "INVALID_PARTICIPANT_SETTING"
        );

        expect(conversation.save).not.toHaveBeenCalled();
      }
    );
  });

  // ---------------------------------------------------------------------------
  // closeConversation
  // ---------------------------------------------------------------------------

  describe("closeConversation", () => {
    it("should close a direct conversation by a participant", async () => {
      const conversation = mockConversation(
        createConversationDocument()
      );

      const userId = conversation.participants[1].user;

      const result = await closeConversation(
        conversation._id,
        userId
      );

      expect(result.status).toBe("closed");
      expect(result.closedBy).toEqual(userId);
      expect(result.closedAt).toBeInstanceOf(Date);
      expect(conversation.save).toHaveBeenCalledTimes(1);
    });

    it("should allow a group administrator to close a group", async () => {
      const conversation = mockConversation(
        mockGroupConversation()
      );

      await closeConversation(
        conversation._id,
        conversation.createdBy
      );

      expect(conversation.status).toBe("closed");
      expect(conversation.closedAt).toBeInstanceOf(Date);
      expect(conversation.closedBy).toEqual(
        conversation.createdBy
      );
    });

    it("should reject closing a group by a member", async () => {
      const conversation = mockConversation(
        mockGroupConversation()
      );

      await expectAppError(
        closeConversation(
          conversation._id,
          conversation.participants[1].user
        ),
        403,
        "CONVERSATION_ADMIN_REQUIRED"
      );

      expect(conversation.save).not.toHaveBeenCalled();
    });

    it("should reject closing by a non-participant", async () => {
      const conversation = mockConversation(
        createConversationDocument()
      );

      await expectAppError(
        closeConversation(
          conversation._id,
          createId()
        ),
        403,
        "NOT_CONVERSATION_PARTICIPANT"
      );
    });

    it("should reject closing an already closed conversation", async () => {
      const conversation = mockConversation(
        createConversationDocument({
          status: "closed",
          closedAt: new Date(),
          closedBy: createId(),
        })
      );

      await expectAppError(
        closeConversation(
          conversation._id,
          conversation.createdBy
        ),
        400,
        "CONVERSATION_CLOSED"
      );

      expect(conversation.save).not.toHaveBeenCalled();
    });
  });

  // ---------------------------------------------------------------------------
  // reopenConversation
  // ---------------------------------------------------------------------------

  describe("reopenConversation", () => {
    it("should reopen a closed direct conversation", async () => {
      const conversation = mockConversation(
        createConversationDocument({
          status: "closed",
          closedAt: new Date(),
          closedBy: createId(),
        })
      );

      const result = await reopenConversation(
        conversation._id,
        conversation.createdBy
      );

      expect(result.status).toBe("active");
      expect(result.closedAt).toBeNull();
      expect(result.closedBy).toBeNull();
      expect(conversation.save).toHaveBeenCalledTimes(1);
    });

    it("should allow a group administrator to reopen a group", async () => {
      const conversation = mockConversation(
        mockGroupConversation({
          status: "closed",
          closedAt: new Date(),
          closedBy: createId(),
        })
      );

      await reopenConversation(
        conversation._id,
        conversation.createdBy
      );

      expect(conversation.status).toBe("active");
      expect(conversation.closedAt).toBeNull();
      expect(conversation.closedBy).toBeNull();
    });

    it("should reject reopening a group by a member", async () => {
      const conversation = mockConversation(
        mockGroupConversation({
          status: "closed",
          closedAt: new Date(),
          closedBy: createId(),
        })
      );

      await expectAppError(
        reopenConversation(
          conversation._id,
          conversation.participants[1].user
        ),
        403,
        "CONVERSATION_ADMIN_REQUIRED"
      );

      expect(conversation.save).not.toHaveBeenCalled();
    });

    it("should reject reopening by a non-participant", async () => {
      const conversation = mockConversation(
        createConversationDocument({
          status: "closed",
          closedAt: new Date(),
          closedBy: createId(),
        })
      );

      await expectAppError(
        reopenConversation(
          conversation._id,
          createId()
        ),
        403,
        "NOT_CONVERSATION_PARTICIPANT"
      );
    });

    it("should reject reopening an active conversation", async () => {
      const conversation = mockConversation(
        createConversationDocument()
      );

      await expectAppError(
        reopenConversation(
          conversation._id,
          conversation.createdBy
        ),
        400,
        "CONVERSATION_NOT_CLOSED"
      );

      expect(conversation.save).not.toHaveBeenCalled();
    });
  });
});
