import Follow from "../../models/social/follow.model.js";

import {
  assertDifferentUsers,
  findActiveUserOrThrow,
  assertNoBlockBetweenUsers,
  normalizeObjectId,
} from "./social.helpers.js";

import {
  AppError,
  NotFound,
} from "../../../middlewares/errorHandling/appError.js";

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

async function validateFollowUsers(followerId, followingId) {
  const { firstId: follower, secondId: following } = assertDifferentUsers(
    followerId,
    followingId,
  );

  await Promise.all([
    findActiveUserOrThrow(follower),
    findActiveUserOrThrow(following),
  ]);

  await assertNoBlockBetweenUsers(follower, following);

  return { follower, following };
}

function normalizePagination(options = {}) {
  const pageValue = Number(options.page);
  const limitValue = Number(options.limit);

  const page =
    Number.isInteger(pageValue) && pageValue >= 1 ? pageValue : DEFAULT_PAGE;

  const limit =
    Number.isInteger(limitValue) && limitValue >= 1
      ? Math.min(MAX_LIMIT, limitValue)
      : DEFAULT_LIMIT;

  return {
    page,
    limit,
    skip: (page - 1) * limit,
  };
}

// Follow another user.
export async function followUser(followerId, followingId) {
  const { follower, following } = await validateFollowUsers(
    followerId,
    followingId,
  );

  try {
    return await Follow.create({
      follower,
      following,
    });
  } catch (error) {
    if (error?.code === 11000) {
      throw new AppError(
        409,
        "You are already following this user.",
        "FOLLOW_ALREADY_EXISTS",
      );
    }

    throw error;
  }
}

// Unfollow a user.
export async function unfollowUser(followerId, followingId) {
  const { firstId: follower, secondId: following } = assertDifferentUsers(
    followerId,
    followingId,
  );

  const result = await Follow.findOneAndDelete({
    follower,
    following,
  });

  if (!result) {
    throw NotFound("Follow relationship not found.");
  }

  return result;
}

// Check whether a user follows another user.
export async function isFollowing(followerId, followingId) {
  const { firstId: follower, secondId: following } = assertDifferentUsers(
    followerId,
    followingId,
  );

  return Boolean(
    await Follow.exists({
      follower,
      following,
    }),
  );
}

// Get users following the specified user.
export async function getFollowers(userId, options = {}) {
  const user = normalizeObjectId(userId, "userId");

  await findActiveUserOrThrow(user);

  const { page, limit, skip } = normalizePagination(options);

  const [data, total] = await Promise.all([
    Follow.find({ following: user })
      .populate({
        path: "follower",
        select: "display_name avatar account_status",
      })
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),

    Follow.countDocuments({ following: user }),
  ]);

  return {
    data,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

// Get users followed by the specified user.
export async function getFollowing(userId, options = {}) {
  const user = normalizeObjectId(userId, "userId");

  await findActiveUserOrThrow(user);

  const { page, limit, skip } = normalizePagination(options);

  const [data, total] = await Promise.all([
    Follow.find({ follower: user })
      .populate({
        path: "following",
        select: "display_name avatar account_status",
      })
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),

    Follow.countDocuments({ follower: user }),
  ]);

  return {
    data,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

/*
2. Follow Service — خدمة المتابعة
سنوفّر العمليات التالية:
العملية	الوظيفة
followUser	متابعة مستخدم
unfollowUser	إلغاء متابعة مستخدم
isFollowing	التحقق مما إذا كان مستخدم يتابع آخر
getFollowers	جلب متابعي مستخدم
getFollowing	جلب المستخدمين الذين يتابعهم مستخدم
*/
