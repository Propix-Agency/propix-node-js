import Block from "../../models/social/block.model.js";

import {
  normalizeObjectId,
  assertDifferentUsers,
  findActiveUserOrThrow,
} from "./social.helpers.js";

import {
  AppError,
  NotFound,
} from "../../../middlewares/errorHandling/appError.js";

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

// Create a block relationship.
export async function blockUser(blockerId, blockedId) {
  const { firstId: blocker, secondId: blocked } = assertDifferentUsers(
    blockerId,
    blockedId,
  );

  await Promise.all([
    findActiveUserOrThrow(blocker),
    findActiveUserOrThrow(blocked),
  ]);

  try {
    return await Block.create({
      blocker,
      blocked,
    });
  } catch (error) {
    if (error?.code === 11000) {
      throw new AppError(
        409,
        "This user is already blocked.",
        "BLOCK_ALREADY_EXISTS",
      );
    }

    throw error;
  }
}

// Remove a block relationship created by the requesting user.
export async function unblockUser(blockerId, blockedId) {
  const { firstId: blocker, secondId: blocked } = assertDifferentUsers(
    blockerId,
    blockedId,
  );

  const result = await Block.findOneAndDelete({
    blocker,
    blocked,
  });

  if (!result) {
    throw NotFound("Block relationship not found.");
  }

  return result;
}

// Check whether one user has blocked another user.
export async function isBlocked(blockerId, blockedId) {
  const { firstId: blocker, secondId: blocked } = assertDifferentUsers(
    blockerId,
    blockedId,
  );

  return Boolean(
    await Block.exists({
      blocker,
      blocked,
    }),
  );
}

// Get users blocked by a specific user.
export async function getBlockedUsers(userId, options = {}) {
  const user = normalizeObjectId(userId, "userId");

  await findActiveUserOrThrow(user);

  const page = Math.max(1, Math.floor(Number(options.page) || DEFAULT_PAGE));

  const limit = Math.min(
    MAX_LIMIT,
    Math.max(1, Math.floor(Number(options.limit) || DEFAULT_LIMIT)),
  );

  const skip = (page - 1) * limit;

  const [blocks, total] = await Promise.all([
    Block.find({ blocker: user })
      .populate({
        path: "blocked",
        select: "display_name avatar account_status",
      })
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),

    Block.countDocuments({ blocker: user }),
  ]);

  return {
    data: blocks,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

/*
1. Block Service — خدمة الحظر
سنوفّر أربع عمليات أساسية:
العملية	الوظيفة
blockUser	حظر مستخدم
unblockUser	إلغاء حظر مستخدم
isBlocked	التحقق من وجود حظر باتجاه محدد
getBlockedUsers	جلب قائمة المستخدمين الذين حظرهم المستخدم


قرارات التنفيذ:
- لا يمكن للمستخدم حظر نفسه.
- يجب أن يكون كلا الحسابين موجوداً ونشطاً.
- الحظر علاقة اتجاهية: إذا حظر A المستخدم B، فهذا لا يعني أن B حظر A.
- منع تكرار الحظر، مع معالجة تعارض duplicate key الناتج عن الطلبات المتزامنة.
- لا نسمح بإلغاء حظر علاقة أنشأها مستخدم آخر.
*/
