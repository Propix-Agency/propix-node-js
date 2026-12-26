import Comment from "../../models/social/comment.model.js";

import {
  normalizeObjectId,
  findActiveUserOrThrow,
  findSocialTargetOrThrow,
  assertNoBlockBetweenUsers,
} from "./social.helpers.js";

import {
  AppError,
  NotFound,
} from "../../../middlewares/errorHandling/appError.js";

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

// Create a comment or a reply.
export async function createComment(
  authorId,
  targetType,
  targetId,
  content,
  parentCommentId = null,
) {
  const author = normalizeObjectId(authorId, "authorId");

  await findActiveUserOrThrow(author);

  const target = await findSocialTargetOrThrow(targetType, targetId);

  let parentComment = null;

  if (parentCommentId) {
    const normalizedParentId = normalizeObjectId(
      parentCommentId,
      "parentCommentId",
    );

    parentComment = await Comment.findById(normalizedParentId);

    if (!parentComment) {
      throw NotFound("Parent comment not found.");
    }

        if (parentComment.isDeleted) {
          throw new AppError(
            400,
            "Cannot reply to a deleted comment.",
            "PARENT_COMMENT_DELETED",
          );
        }

    if (
      parentComment.target_type !== targetType ||
      !parentComment.target_id.equals(target._id)
    ) {
      throw new AppError(
        400,
        "Parent comment belongs to a different target.",
        "PARENT_COMMENT_TARGET_MISMATCH",
      );
    }

    if (parentComment.parentComment) {
      throw new AppError(
        400,
        "Replies to replies are not allowed.",
        "NESTED_REPLY_NOT_ALLOWED",
      );
    }

    await assertNoBlockBetweenUsers(author, parentComment.author);
  }

  return Comment.create({
    author,
    target_type: targetType,
    target_id: target._id,
    content,
    parentComment: parentComment?._id ?? null,
  });
}

// Update the content of an existing comment.
export async function updateComment(authorId, commentId, content) {
  const author = normalizeObjectId(authorId, "authorId");
  const comment = normalizeObjectId(commentId, "commentId");

  await findActiveUserOrThrow(author);

  const existingComment = await Comment.findById(comment);

  if (!existingComment) {
    throw NotFound("Comment not found.");
  }

  if (!existingComment.author.equals(author)) {
    throw new AppError(
      403,
      "You cannot update another user's comment.",
      "COMMENT_UPDATE_FORBIDDEN",
    );
  }

    if (existingComment.isDeleted) {
      throw new AppError(
        400,
        "Deleted comments cannot be updated.",
        "COMMENT_ALREADY_DELETED",
      );
    }

  existingComment.content = content;

  await existingComment.save();

  return existingComment;
}

// Delete a comment owned by the requesting user.
// Delete a comment while preserving its replies.
export async function deleteComment(authorId, commentId) {
  const author = normalizeObjectId(authorId, "authorId");
  const comment = normalizeObjectId(commentId, "commentId");

  await findActiveUserOrThrow(author);

  const existingComment = await Comment.findById(comment);

  if (!existingComment) {
    throw NotFound("Comment not found.");
  }

  if (!existingComment.author.equals(author)) {
    throw new AppError(
      403,
      "You cannot delete another user's comment.",
      "COMMENT_DELETE_FORBIDDEN",
    );
  }

  if (existingComment.isDeleted) {
    throw new AppError(
      400,
      "Comment has already been deleted.",
      "COMMENT_ALREADY_DELETED",
    );
  }

  const hasReplies = await Comment.exists({
    parentComment: comment,
  });

  if (hasReplies) {
    existingComment.isDeleted = true;
    existingComment.deletedAt = new Date();
    existingComment.content = "This comment was deleted.";

    await existingComment.save();

    return existingComment;
  }

  const result = await Comment.findOneAndDelete({
    _id: comment,
    author,
  });

  if (!result) {
    throw NotFound("Comment not found.");
  }

  return result;
}

// Get comments for a target.
export async function getComments(targetType, targetId, options = {}) {
  await findSocialTargetOrThrow(targetType, targetId);

  const target = normalizeObjectId(targetId, "targetId");

  const page = Math.max(1, Math.floor(Number(options.page) || DEFAULT_PAGE));

  const limit = Math.min(
    MAX_LIMIT,
    Math.max(1, Math.floor(Number(options.limit) || DEFAULT_LIMIT)),
  );

  const skip = (page - 1) * limit;

  const filter = {
    target_type: targetType,
    target_id: target,
    parentComment: null,
  };

  const [comments, total] = await Promise.all([
    Comment.find(filter)
      .populate({
        path: "author",
        select: "display_name avatar account_status",
      })
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),

    Comment.countDocuments(filter),
  ]);

  return {
    data: comments,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

// Get replies belonging to a parent comment.
export async function getCommentReplies(parentCommentId, options = {}) {
  const parentId = normalizeObjectId(parentCommentId, "parentCommentId");

  const parentComment = await Comment.findById(parentId);

  if (!parentComment) {
    throw NotFound("Parent comment not found.");
  }

  const page = Math.max(1, Math.floor(Number(options.page) || DEFAULT_PAGE));

  const limit = Math.min(
    MAX_LIMIT,
    Math.max(1, Math.floor(Number(options.limit) || DEFAULT_LIMIT)),
  );

  const skip = (page - 1) * limit;

  const filter = {
    parentComment: parentId,
  };

  const [replies, total] = await Promise.all([
    Comment.find(filter)
      .populate({
        path: "author",
        select: "display_name avatar account_status",
      })
      .sort({ createdAt: 1, _id: 1 })
      .skip(skip)
      .limit(limit)
      .lean(),

    Comment.countDocuments(filter),
  ]);

  return {
    data: replies,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

/*
Comment Service — خدمة التعليقات
هذه الخدمة أكثر تعقيداً قليلاً؛ لأن نموذج التعليقات يدعم:
- Property, Service, Post كأهداف للتعليق.
- التعليقات المتداخلة عبر parentComment.
- التحقق من أن التعليق الأب ينتمي إلى الهدف نفسه.
- منع الرد على تعليق غير موجود.
- منع المستخدم غير النشط من التعليق.
- منع التفاعل عند وجود حظر بين المستخدمين.
- التحقق من أن صاحب التعليق هو من يحذفه.

قرارات مهمة قبل الاختبار:
1. اعتمدنا مستوى واحداً للردود: تعليق رئيسي وردود عليه، دون السماح بردود متداخلة بلا حدود.
2. getComments يعيد التعليقات الرئيسية فقط، بينما getCommentReplies يعيد الردود.
3. حذف التعليق هنا حذف فعلي Hard Delete. إذا كان نموذجك الحالي لا يملك آلية soft delete، فهذا يتوافق مع حقوله الحالية، لكن يجب أن نراجع لاحقاً أثر ذلك على الردود قبل اعتماد سياسة الحذف النهائية.
4. التحقق من الحظر مطلوب عند الرد على تعليق مستخدم آخر؛ أما التعليق الرئيسي فلا توجد علاقة مباشرة مع مستخدم آخر تستلزم ذلك.
*/
