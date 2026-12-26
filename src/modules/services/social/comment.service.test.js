
import mongoose from "mongoose";

import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const mocks = vi.hoisted(() => ({
  Comment: {
    create: vi.fn(),
    findById: vi.fn(),
    findOneAndDelete: vi.fn(),
    exists: vi.fn(),
    find: vi.fn(),
    countDocuments: vi.fn(),
  },

  normalizeObjectId: vi.fn(),
  findActiveUserOrThrow: vi.fn(),
  findSocialTargetOrThrow: vi.fn(),
  assertNoBlockBetweenUsers: vi.fn(),
}));

vi.mock("../../models/social/comment.model.js", () => ({
  default: mocks.Comment,
}));

vi.mock("./social.helpers.js", () => ({
  normalizeObjectId: mocks.normalizeObjectId,
  findActiveUserOrThrow: mocks.findActiveUserOrThrow,
  findSocialTargetOrThrow: mocks.findSocialTargetOrThrow,
  assertNoBlockBetweenUsers: mocks.assertNoBlockBetweenUsers,
}));

import {
  createComment,
  updateComment,
  deleteComment,
  getComments,
  getCommentReplies,
} from "./comment.service.js";

// -----------------------------------------------------------------------------
// Test Data
// -----------------------------------------------------------------------------

let authorId;
let otherAuthorId;
let targetId;
let parentId;
let commentId;

let target;

let existingComment;
let parentComment;

function createFindQuery(result) {
  const query = {
    populate: vi.fn(),
    sort: vi.fn(),
    skip: vi.fn(),
    limit: vi.fn(),
    lean: vi.fn(),
  };

  query.populate.mockReturnValue(query);
  query.sort.mockReturnValue(query);
  query.skip.mockReturnValue(query);
  query.limit.mockReturnValue(query);
  query.lean.mockResolvedValue(result);

  return query;
}

beforeEach(() => {
  vi.clearAllMocks();

  authorId = new mongoose.Types.ObjectId();
  otherAuthorId = new mongoose.Types.ObjectId();
  targetId = new mongoose.Types.ObjectId();
  parentId = new mongoose.Types.ObjectId();
  commentId = new mongoose.Types.ObjectId();

  target = {
    _id: targetId,
  };

  existingComment = {
    _id: commentId,
    author: authorId,
    content: "Old comment",
    save: vi.fn().mockResolvedValue(undefined),
  };

  parentComment = {
    _id: parentId,
    author: otherAuthorId,
    target_type: "Property",
    target_id: targetId,
    parentComment: null,
  };

  mocks.normalizeObjectId.mockImplementation((value) => value);

  mocks.findActiveUserOrThrow.mockResolvedValue({
    _id: authorId,
  });

  mocks.findSocialTargetOrThrow.mockResolvedValue(target);

  mocks.assertNoBlockBetweenUsers.mockResolvedValue(undefined);
});

// -----------------------------------------------------------------------------
// Create Comment
// -----------------------------------------------------------------------------

describe("Comment Service", () => {
  describe("createComment", () => {
    it("should create a root comment", async () => {
      const createdComment = {
        _id: commentId,
        content: "Great property",
      };

      mocks.Comment.create.mockResolvedValue(createdComment);

      const result = await createComment(
        authorId,
        "Property",
        targetId,
        "Great property",
      );

      expect(mocks.findActiveUserOrThrow).toHaveBeenCalledWith(
        authorId,
      );

      expect(mocks.findSocialTargetOrThrow).toHaveBeenCalledWith(
        "Property",
        targetId,
      );

      expect(mocks.Comment.create).toHaveBeenCalledWith({
        author: authorId,
        target_type: "Property",
        target_id: targetId,
        content: "Great property",
        parentComment: null,
      });

      expect(result).toBe(createdComment);
    });

        it("should reject replies to deleted comments", async () => {
          mocks.Comment.findById.mockResolvedValue({
            ...parentComment,
            isDeleted: true,
            deletedAt: new Date(),
          });

          await expect(
            createComment(authorId, "Property", targetId, "I agree", parentId),
          ).rejects.toMatchObject({
            statusCode: 400,
            code: "PARENT_COMMENT_DELETED",
          });

          expect(mocks.Comment.create).not.toHaveBeenCalled();
        });

    it("should create a reply to a comment on the same target", async () => {
      mocks.Comment.findById.mockResolvedValue(parentComment);

      const createdReply = {
        _id: commentId,
        parentComment: parentId,
      };

      mocks.Comment.create.mockResolvedValue(createdReply);

      const result = await createComment(
        authorId,
        "Property",
        targetId,
        "I agree",
        parentId,
      );

      expect(mocks.Comment.findById).toHaveBeenCalledWith(
        parentId,
      );

      expect(
        mocks.assertNoBlockBetweenUsers,
      ).toHaveBeenCalledWith(authorId, otherAuthorId);

      expect(mocks.Comment.create).toHaveBeenCalledWith({
        author: authorId,
        target_type: "Property",
        target_id: targetId,
        content: "I agree",
        parentComment: parentId,
      });

      expect(result).toBe(createdReply);
    });

    it("should reject when the parent comment does not exist", async () => {
      mocks.Comment.findById.mockResolvedValue(null);

      await expect(
        createComment(
          authorId,
          "Property",
          targetId,
          "Reply",
          parentId,
        ),
      ).rejects.toMatchObject({
        statusCode: 404,
        code: "NOT_FOUND",
      });

      expect(mocks.Comment.create).not.toHaveBeenCalled();
    });

    it("should reject when the parent belongs to a different target type", async () => {
      mocks.Comment.findById.mockResolvedValue({
        ...parentComment,
        target_type: "Post",
      });

      await expect(
        createComment(
          authorId,
          "Property",
          targetId,
          "Reply",
          parentId,
        ),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "PARENT_COMMENT_TARGET_MISMATCH",
      });

      expect(mocks.Comment.create).not.toHaveBeenCalled();
    });

    it("should reject when the parent belongs to a different target ID", async () => {
      const differentTargetId = new mongoose.Types.ObjectId();

      mocks.Comment.findById.mockResolvedValue({
        ...parentComment,
        target_id: differentTargetId,
      });

      await expect(
        createComment(
          authorId,
          "Property",
          targetId,
          "Reply",
          parentId,
        ),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "PARENT_COMMENT_TARGET_MISMATCH",
      });

      expect(mocks.Comment.create).not.toHaveBeenCalled();
    });

    it("should reject replies to another reply", async () => {
      mocks.Comment.findById.mockResolvedValue({
        ...parentComment,
        parentComment: new mongoose.Types.ObjectId(),
      });

      await expect(
        createComment(
          authorId,
          "Property",
          targetId,
          "Nested reply",
          parentId,
        ),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "NESTED_REPLY_NOT_ALLOWED",
      });

      expect(mocks.Comment.create).not.toHaveBeenCalled();
    });

    it("should check for blocking between users when creating a reply", async () => {
      mocks.Comment.findById.mockResolvedValue(parentComment);

      mocks.assertNoBlockBetweenUsers.mockRejectedValue(
        new Error("Interaction blocked"),
      );

      await expect(
        createComment(
          authorId,
          "Property",
          targetId,
          "Reply",
          parentId,
        ),
      ).rejects.toThrow("Interaction blocked");

      expect(mocks.Comment.create).not.toHaveBeenCalled();
    });

    it("should reject when the author is inactive", async () => {
      mocks.findActiveUserOrThrow.mockRejectedValue(
        new Error("User is not active"),
      );

      await expect(
        createComment(
          authorId,
          "Property",
          targetId,
          "Comment",
        ),
      ).rejects.toThrow("User is not active");

      expect(mocks.Comment.create).not.toHaveBeenCalled();
    });

    it("should reject when the target does not exist", async () => {
      mocks.findSocialTargetOrThrow.mockRejectedValue(
        new Error("Target not found"),
      );

      await expect(
        createComment(
          authorId,
          "Property",
          targetId,
          "Comment",
        ),
      ).rejects.toThrow("Target not found");

      expect(mocks.Comment.create).not.toHaveBeenCalled();
    });

    it("should propagate database errors", async () => {
      mocks.Comment.create.mockRejectedValue(
        new Error("Database error"),
      );

      await expect(
        createComment(
          authorId,
          "Property",
          targetId,
          "Comment",
        ),
      ).rejects.toThrow("Database error");
    });
  });

  // ---------------------------------------------------------------------------
  // Update Comment
  // ---------------------------------------------------------------------------

  describe("updateComment", () => {
    it("should update the author's own comment", async () => {
      mocks.Comment.findById.mockResolvedValue(existingComment);

      const result = await updateComment(
        authorId,
        commentId,
        "Updated comment",
      );

      expect(existingComment.content).toBe(
        "Updated comment",
      );

      expect(existingComment.save).toHaveBeenCalledOnce();

      expect(result).toBe(existingComment);
    });

        it("should reject when the comment is already deleted", async () => {
          existingComment.isDeleted = true;
          existingComment.deletedAt = new Date();

          mocks.Comment.findById.mockResolvedValue(existingComment);

          await expect(
            updateComment(authorId, commentId, "Updated comment"),
          ).rejects.toMatchObject({
            statusCode: 400,
            code: "COMMENT_ALREADY_DELETED",
          });

          expect(existingComment.save).not.toHaveBeenCalled();
        });

    it("should reject when the comment does not exist", async () => {
      mocks.Comment.findById.mockResolvedValue(null);

      await expect(
        updateComment(
          authorId,
          commentId,
          "Updated comment",
        ),
      ).rejects.toMatchObject({
        statusCode: 404,
        code: "NOT_FOUND",
      });
    });

    it("should reject when another user owns the comment", async () => {
      mocks.Comment.findById.mockResolvedValue({
        ...existingComment,
        author: otherAuthorId,
      });

      await expect(
        updateComment(
          authorId,
          commentId,
          "Updated comment",
        ),
      ).rejects.toMatchObject({
        statusCode: 403,
        code: "COMMENT_UPDATE_FORBIDDEN",
      });
    });

    it("should reject when the author is inactive", async () => {
      mocks.findActiveUserOrThrow.mockRejectedValue(
        new Error("User is not active"),
      );

      await expect(
        updateComment(
          authorId,
          commentId,
          "Updated comment",
        ),
      ).rejects.toThrow("User is not active");

      expect(mocks.Comment.findById).not.toHaveBeenCalled();
    });

    it("should propagate save errors", async () => {
      existingComment.save.mockRejectedValue(
        new Error("Save failed"),
      );

      mocks.Comment.findById.mockResolvedValue(existingComment);

      await expect(
        updateComment(
          authorId,
          commentId,
          "Updated comment",
        ),
      ).rejects.toThrow("Save failed");
    });
  });

  // ---------------------------------------------------------------------------
  // Delete Comment
  // ---------------------------------------------------------------------------

    describe("deleteComment", () => {
      it("should soft delete a comment that has replies", async () => {
        const deletedAtBefore = new Date();

        existingComment.isDeleted = false;
        mocks.Comment.findById.mockResolvedValue(existingComment);
        mocks.Comment.exists.mockResolvedValue({
          _id: new mongoose.Types.ObjectId(),
        });

        const result = await deleteComment(authorId, commentId);

        expect(mocks.Comment.findById).toHaveBeenCalledWith(commentId);

        expect(mocks.Comment.exists).toHaveBeenCalledWith({
          parentComment: commentId,
        });

        expect(existingComment.isDeleted).toBe(true);
        expect(existingComment.deletedAt).toBeInstanceOf(Date);
        expect(existingComment.deletedAt.getTime()).toBeGreaterThanOrEqual(
          deletedAtBefore.getTime(),
        );
        expect(existingComment.content).toBe("This comment was deleted.");

        expect(existingComment.save).toHaveBeenCalled();
        expect(mocks.Comment.findOneAndDelete).not.toHaveBeenCalled();
        expect(result).toBe(existingComment);
      });

      it("should permanently delete a comment without replies", async () => {
        mocks.Comment.findById.mockResolvedValue(existingComment);
        mocks.Comment.exists.mockResolvedValue(null);
        mocks.Comment.findOneAndDelete.mockResolvedValue(existingComment);

        const result = await deleteComment(authorId, commentId);

        expect(mocks.Comment.exists).toHaveBeenCalledWith({
          parentComment: commentId,
        });

        expect(mocks.Comment.findOneAndDelete).toHaveBeenCalledWith({
          _id: commentId,
          author: authorId,
        });

        expect(result).toBe(existingComment);
      });

      it("should throw NotFound when the comment does not exist", async () => {
        mocks.Comment.findById.mockResolvedValue(null);

        await expect(deleteComment(authorId, commentId)).rejects.toMatchObject({
          statusCode: 404,
          code: "NOT_FOUND",
        });

        expect(mocks.Comment.exists).not.toHaveBeenCalled();
      });

      it("should reject when another user owns the comment", async () => {
        existingComment.author = otherAuthorId;
        mocks.Comment.findById.mockResolvedValue(existingComment);

        await expect(deleteComment(authorId, commentId)).rejects.toMatchObject({
          statusCode: 403,
          code: "COMMENT_DELETE_FORBIDDEN",
        });

        expect(mocks.Comment.exists).not.toHaveBeenCalled();
        expect(mocks.Comment.findOneAndDelete).not.toHaveBeenCalled();
      });

      it("should reject when the comment is already deleted", async () => {
        existingComment.isDeleted = true;
        existingComment.deletedAt = new Date();

        mocks.Comment.findById.mockResolvedValue(existingComment);

        await expect(deleteComment(authorId, commentId)).rejects.toMatchObject({
          statusCode: 400,
          code: "COMMENT_ALREADY_DELETED",
        });

        expect(mocks.Comment.exists).not.toHaveBeenCalled();
        expect(mocks.Comment.findOneAndDelete).not.toHaveBeenCalled();
      });

      it("should reject when the author is inactive", async () => {
        mocks.findActiveUserOrThrow.mockRejectedValue(
          new Error("User is not active"),
        );

        await expect(deleteComment(authorId, commentId)).rejects.toThrow(
          "User is not active",
        );

        expect(mocks.Comment.findById).not.toHaveBeenCalled();
      });

      it("should propagate comment lookup errors", async () => {
        mocks.Comment.findById.mockRejectedValue(new Error("Lookup failed"));

        await expect(deleteComment(authorId, commentId)).rejects.toThrow(
          "Lookup failed",
        );
      });

      it("should propagate reply lookup errors", async () => {
        mocks.Comment.findById.mockResolvedValue(existingComment);
        mocks.Comment.exists.mockRejectedValue(
          new Error("Reply lookup failed"),
        );

        await expect(deleteComment(authorId, commentId)).rejects.toThrow(
          "Reply lookup failed",
        );
      });

      it("should propagate save errors during soft deletion", async () => {
        existingComment.save.mockRejectedValue(new Error("Save failed"));

        mocks.Comment.findById.mockResolvedValue(existingComment);
        mocks.Comment.exists.mockResolvedValue({
          _id: new mongoose.Types.ObjectId(),
        });

        await expect(deleteComment(authorId, commentId)).rejects.toThrow(
          "Save failed",
        );
      });

      it("should propagate permanent deletion errors", async () => {
        mocks.Comment.findById.mockResolvedValue(existingComment);
        mocks.Comment.exists.mockResolvedValue(null);
        mocks.Comment.findOneAndDelete.mockRejectedValue(
          new Error("Delete failed"),
        );

        await expect(deleteComment(authorId, commentId)).rejects.toThrow(
          "Delete failed",
        );
      });
    });

  // ---------------------------------------------------------------------------
  // Get Comments
  // ---------------------------------------------------------------------------

  describe("getComments", () => {
    it("should retrieve root comments for a target", async () => {
      const comments = [
        { _id: commentId, content: "First comment" },
      ];

      const query = createFindQuery(comments);

      mocks.Comment.find.mockReturnValue(query);
      mocks.Comment.countDocuments.mockResolvedValue(1);

      const result = await getComments(
        "Property",
        targetId,
      );

      expect(
        mocks.findSocialTargetOrThrow,
      ).toHaveBeenCalledWith("Property", targetId);

      expect(mocks.Comment.find).toHaveBeenCalledWith({
        target_type: "Property",
        target_id: targetId,
        parentComment: null,
      });

      expect(query.populate).toHaveBeenCalledWith({
        path: "author",
        select: "display_name avatar account_status",
      });

      expect(query.sort).toHaveBeenCalledWith({
        createdAt: -1,
        _id: -1,
      });

      expect(result.data).toBe(comments);

      expect(result.pagination).toEqual({
        page: 1,
        limit: 20,
        total: 1,
        totalPages: 1,
      });
    });

    it("should apply pagination options", async () => {
      const query = createFindQuery([]);

      mocks.Comment.find.mockReturnValue(query);
      mocks.Comment.countDocuments.mockResolvedValue(12);

      const result = await getComments(
        "Property",
        targetId,
        {
          page: 2,
          limit: 5,
        },
      );

      expect(query.skip).toHaveBeenCalledWith(5);
      expect(query.limit).toHaveBeenCalledWith(5);

      expect(result.pagination).toEqual({
        page: 2,
        limit: 5,
        total: 12,
        totalPages: 3,
      });
    });

    it("should use default pagination values", async () => {
      const query = createFindQuery([]);

      mocks.Comment.find.mockReturnValue(query);
      mocks.Comment.countDocuments.mockResolvedValue(0);

      const result = await getComments(
        "Property",
        targetId,
        {},
      );

      expect(query.skip).toHaveBeenCalledWith(0);
      expect(query.limit).toHaveBeenCalledWith(20);

      expect(result.pagination.page).toBe(1);
      expect(result.pagination.limit).toBe(20);
    });

    it("should enforce the maximum pagination limit", async () => {
      const query = createFindQuery([]);

      mocks.Comment.find.mockReturnValue(query);
      mocks.Comment.countDocuments.mockResolvedValue(0);

      const result = await getComments(
        "Property",
        targetId,
        {
          page: 1,
          limit: 500,
        },
      );

      expect(query.limit).toHaveBeenCalledWith(100);
      expect(result.pagination.limit).toBe(100);
    });

    it("should return zero total pages when no comments exist", async () => {
      const query = createFindQuery([]);

      mocks.Comment.find.mockReturnValue(query);
      mocks.Comment.countDocuments.mockResolvedValue(0);

      const result = await getComments(
        "Property",
        targetId,
      );

      expect(result.pagination.total).toBe(0);
      expect(result.pagination.totalPages).toBe(0);
    });

    it("should reject when the target does not exist", async () => {
      mocks.findSocialTargetOrThrow.mockRejectedValue(
        new Error("Target not found"),
      );

      await expect(
        getComments("Property", targetId),
      ).rejects.toThrow("Target not found");

      expect(mocks.Comment.find).not.toHaveBeenCalled();
    });
  });

  // ---------------------------------------------------------------------------
  // Get Comment Replies
  // ---------------------------------------------------------------------------

  describe("getCommentReplies", () => {
    it("should retrieve replies belonging to a parent comment", async () => {
      const replies = [
        { _id: commentId, content: "First reply" },
      ];

      const query = createFindQuery(replies);

      mocks.Comment.findById.mockResolvedValue(parentComment);
      mocks.Comment.find.mockReturnValue(query);
      mocks.Comment.countDocuments.mockResolvedValue(1);

      const result = await getCommentReplies(parentId);

      expect(mocks.Comment.findById).toHaveBeenCalledWith(
        parentId,
      );

      expect(mocks.Comment.find).toHaveBeenCalledWith({
        parentComment: parentId,
      });

      expect(query.populate).toHaveBeenCalledWith({
        path: "author",
        select: "display_name avatar account_status",
      });

      expect(result.data).toBe(replies);

      expect(result.pagination).toEqual({
        page: 1,
        limit: 20,
        total: 1,
        totalPages: 1,
      });
    });

        it("should retrieve replies when the parent comment is soft deleted", async () => {
          const replies = [{ _id: commentId, content: "First reply" }];

          const deletedParent = {
            ...parentComment,
            isDeleted: true,
            deletedAt: new Date(),
            content: "This comment was deleted.",
          };

          const query = createFindQuery(replies);

          mocks.Comment.findById.mockResolvedValue(deletedParent);
          mocks.Comment.find.mockReturnValue(query);
          mocks.Comment.countDocuments.mockResolvedValue(1);

          const result = await getCommentReplies(parentId);

          expect(mocks.Comment.find).toHaveBeenCalledWith({
            parentComment: parentId,
          });

          expect(result.data).toBe(replies);
        });

    it("should return replies in oldest-first order", async () => {
      const query = createFindQuery([]);

      mocks.Comment.findById.mockResolvedValue(parentComment);
      mocks.Comment.find.mockReturnValue(query);
      mocks.Comment.countDocuments.mockResolvedValue(0);

      await getCommentReplies(parentId);

      expect(query.sort).toHaveBeenCalledWith({
        createdAt: 1,
        _id: 1,
      });
    });

    it("should apply pagination options", async () => {
      const query = createFindQuery([]);

      mocks.Comment.findById.mockResolvedValue(parentComment);
      mocks.Comment.find.mockReturnValue(query);
      mocks.Comment.countDocuments.mockResolvedValue(15);

      const result = await getCommentReplies(
        parentId,
        {
          page: 3,
          limit: 5,
        },
      );

      expect(query.skip).toHaveBeenCalledWith(10);
      expect(query.limit).toHaveBeenCalledWith(5);

      expect(result.pagination).toEqual({
        page: 3,
        limit: 5,
        total: 15,
        totalPages: 3,
      });
    });

    it("should reject when the parent comment does not exist", async () => {
      mocks.Comment.findById.mockResolvedValue(null);

      await expect(
        getCommentReplies(parentId),
      ).rejects.toMatchObject({
        statusCode: 404,
        code: "NOT_FOUND",
      });

      expect(mocks.Comment.find).not.toHaveBeenCalled();
    });

    it("should return zero total pages when no replies exist", async () => {
      const query = createFindQuery([]);

      mocks.Comment.findById.mockResolvedValue(parentComment);
      mocks.Comment.find.mockReturnValue(query);
      mocks.Comment.countDocuments.mockResolvedValue(0);

      const result = await getCommentReplies(parentId);

      expect(result.pagination.total).toBe(0);
      expect(result.pagination.totalPages).toBe(0);
    });
  });
});
