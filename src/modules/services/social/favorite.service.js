
import Favorite from "../../models/social/favorite.model.js";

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

// Add a target to the user's favorites.
export async function addFavorite(userId, targetType, targetId) {
  const user = normalizeObjectId(userId, "userId");

  await findActiveUserOrThrow(user);

  const target = await findSocialTargetOrThrow(
    targetType,
    targetId,
  );

  try {
    return await Favorite.create({
      user,
      target_type: targetType,
      target_id: target._id,
    });
  } catch (error) {
    if (error?.code === 11000) {
      throw new AppError(
        409,
        "This target is already in your favorites.",
        "FAVORITE_ALREADY_EXISTS",
      );
    }

    throw error;
  }
}

// Remove a target from the user's favorites.
export async function removeFavorite(userId, targetType, targetId) {
  const user = normalizeObjectId(userId, "userId");
  const target = normalizeObjectId(targetId, "targetId");

  getSocialTargetModel(targetType);

  const result = await Favorite.findOneAndDelete({
    user,
    target_type: targetType,
    target_id: target,
  });

  if (!result) {
    throw NotFound("Favorite not found.");
  }

  return result;
}

// Check whether a target exists in the user's favorites.
export async function isFavorite(userId, targetType, targetId) {
  const user = normalizeObjectId(userId, "userId");
  const target = normalizeObjectId(targetId, "targetId");

  getSocialTargetModel(targetType);

  return Boolean(
    await Favorite.exists({
      user,
      target_type: targetType,
      target_id: target,
    }),
  );
}

// Get all favorites belonging to a user.
export async function getFavorites(userId, options = {}) {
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

  const [favorites, total] = await Promise.all([
    Favorite.find({ user })
      .populate({
        path: "target_id",
      })
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),

    Favorite.countDocuments({ user }),
  ]);

  return {
    data: favorites,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}
