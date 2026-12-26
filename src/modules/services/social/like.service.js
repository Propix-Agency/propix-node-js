
import Like from "../../models/social/like.model.js";

import {
  normalizeObjectId,
  getSocialTargetModel,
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

// Add a like to a target.
export async function addLike(userId, targetType, targetId) {
  const user = normalizeObjectId(userId, "userId");

  await findActiveUserOrThrow(user);

  const target = await findSocialTargetOrThrow(
    targetType,
    targetId,
  );

  try {
    return await Like.create({
      user,
      target_type: targetType,
      target_id: target._id,
    });
  } catch (error) {
    if (error?.code === 11000) {
      throw new AppError(
        409,
        "You have already liked this target.",
        "LIKE_ALREADY_EXISTS",
      );
    }

    throw error;
  }
}

// Remove a like from a target.
export async function removeLike(userId, targetType, targetId) {
  const user = normalizeObjectId(userId, "userId");
  const target = normalizeObjectId(targetId, "targetId");

  getSocialTargetModel(targetType);

  const result = await Like.findOneAndDelete({
    user,
    target_type: targetType,
    target_id: target,
  });

  if (!result) {
    throw NotFound("Like not found.");
  }

  return result;
}

// Check whether a user has liked a target.
export async function isLiked(userId, targetType, targetId) {
  const user = normalizeObjectId(userId, "userId");
  const target = normalizeObjectId(targetId, "targetId");

  getSocialTargetModel(targetType);

  return Boolean(
    await Like.exists({
      user,
      target_type: targetType,
      target_id: target,
    }),
  );
}

// Get all likes made by a user.
export async function getLikes(userId, options = {}) {
  const user = normalizeObjectId(userId, "userId");

  await findActiveUserOrThrow(user);

  const pageValue = Number(options.page);
  const limitValue = Number(options.limit);

  const page =
    Number.isFinite(pageValue) && pageValue > 0
      ? Math.max(1, Math.floor(pageValue))
      : DEFAULT_PAGE;

  const limit =
    Number.isFinite(limitValue) && limitValue > 0
      ? Math.min(MAX_LIMIT, Math.max(1, Math.floor(limitValue)))
      : DEFAULT_LIMIT;

  const skip = (page - 1) * limit;

  const [likes, total] = await Promise.all([
    Like.find({ user })
      .populate({
        path: "target_id",
      })
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),

    Like.countDocuments({ user }),
  ]);

  return {
    data: likes,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}
