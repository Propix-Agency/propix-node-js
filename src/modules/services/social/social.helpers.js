import mongoose from "mongoose";

import Service from "../../models/personas/users/serviceProvider/service/service.model.js";
import User from "../../models/personas/users/user/user.model.js";
import Property from "../../models/property/property.model.js";
import Post from "../../models/social/post.model.js";

import Block from "../../models/social/block.model.js";
import Comment from "../../models/social/comment.model.js";
import Review from "../../models/social/review.model.js";

import {
  AppError,
  NotFound,
} from "../../../middlewares/errorHandling/appError.js";

// Supported polymorphic target models.
export const SOCIAL_TARGET_MODELS = Object.freeze({
  User,
  Property,
  Service,
  Post,
  Comment,
  Review,
});

// Normalize an ObjectId or a document containing an _id.
export function normalizeObjectId(value, field = "id") {
  const candidate =
    value &&
    typeof value === "object" &&
    !(value instanceof mongoose.Types.ObjectId)
      ? value._id
      : value;

  if (candidate instanceof mongoose.Types.ObjectId) {
    return candidate;
  }

  if (typeof candidate !== "string" || !/^[a-fA-F0-9]{24}$/.test(candidate)) {
    throw new AppError(
      400,
      `${field} must be a valid MongoDB ObjectId.`,
      "INVALID_REFERENCE",
    );
  }

  return new mongoose.Types.ObjectId(candidate);
}

// Resolve a supported target model.
export function getSocialTargetModel(targetType) {
  if (
    typeof targetType !== "string" ||
    !Object.hasOwn(SOCIAL_TARGET_MODELS, targetType)
  ) {
    throw new AppError(
      400,
      `Unsupported social target type: ${String(targetType)}.`,
      "INVALID_TARGET_TYPE",
    );
  }

  return SOCIAL_TARGET_MODELS[targetType];
}

// Reject operations where both user IDs are identical.
export function assertDifferentUsers(firstUserId, secondUserId) {
  const firstId = normalizeObjectId(firstUserId, "firstUserId");
  const secondId = normalizeObjectId(secondUserId, "secondUserId");

  if (firstId.equals(secondId)) {
    throw new AppError(
      400,
      "This operation cannot be performed between the same user.",
      "SELF_INTERACTION_NOT_ALLOWED",
    );
  }

  return {
    firstId,
    secondId,
  };
}

// Find an existing active user.
export async function findActiveUserOrThrow(userId, options = {}) {
  const normalizedUserId = normalizeObjectId(userId, "userId");

  let query = User.findById(normalizedUserId);

  if (options.session) {
    query = query.session(options.session);
  }

  const user = await query;

  if (!user || user.deleted_at) {
    throw NotFound("User not found.");
  }

  if (user.account_status !== "active") {
    throw new AppError(
      403,
      "This user account is not active.",
      "USER_ACCOUNT_INACTIVE",
    );
  }

  return user;
}

// Find an existing supported target.
export async function findSocialTargetOrThrow(
  targetType,
  targetId,
  options = {},
) {
  const Model = getSocialTargetModel(targetType);
  const normalizedTargetId = normalizeObjectId(targetId, "targetId");

  let query = Model.findById(normalizedTargetId);

  if (options.session) {
    query = query.session(options.session);
  }

  const target = await query;

  if (!target) {
    throw NotFound(`${targetType} not found.`);
  }

  return target;
}

// Find a block relationship in either direction.
export async function findBlockBetweenUsers(
  firstUserId,
  secondUserId,
  options = {},
) {
  const { firstId, secondId } = assertDifferentUsers(firstUserId, secondUserId);

  let query = Block.findOne({
    $or: [
      {
        blocker: firstId,
        blocked: secondId,
      },
      {
        blocker: secondId,
        blocked: firstId,
      },
    ],
  });

  if (options.session) {
    query = query.session(options.session);
  }

  return query;
}

// Reject interactions when either user has blocked the other.
export async function assertNoBlockBetweenUsers(
  firstUserId,
  secondUserId,
  options = {},
) {
  const block = await findBlockBetweenUsers(firstUserId, secondUserId, options);

  if (block) {
    throw new AppError(
      403,
      "This interaction is not allowed because a block relationship exists.",
      "USER_BLOCKED",
    );
  }

  return true;
}
