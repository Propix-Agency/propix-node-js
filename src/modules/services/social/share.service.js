
import Share from "../../models/social/share.model.js";

import {
  normalizeObjectId,
  findActiveUserOrThrow,
  findSocialTargetOrThrow,
} from "./social.helpers.js";

import {
  AppError,
} from "../../../middlewares/errorHandling/appError.js";

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

// Normalize pagination options.
function getPagination(options = {}) {
  const page = Math.max(
    1,
    Math.floor(Number(options.page) || DEFAULT_PAGE),
  );

  const limit = Math.min(
    MAX_LIMIT,
    Math.max(
      1,
      Math.floor(Number(options.limit) || DEFAULT_LIMIT),
    ),
  );

  return {
    page,
    limit,
    skip: (page - 1) * limit,
  };
}

// Create a share event.
export async function createShare(
  userId,
  targetType,
  targetId,
  channel,
) {
  const user = normalizeObjectId(userId, "userId");

  await findActiveUserOrThrow(user);

  const target = await findSocialTargetOrThrow(
    targetType,
    targetId,
  );

  if (!channel) {
    throw new AppError(
      400,
      "Share channel is required.",
      "SHARE_CHANNEL_REQUIRED",
    );
  }

  return Share.create({
    user,
    target_type: targetType,
    target_id: target._id,
    channel,
  });
}

// Get shares belonging to a target.
export async function getShares(
  targetType,
  targetId,
  options = {},
) {
  await findSocialTargetOrThrow(targetType, targetId);

  const target = normalizeObjectId(targetId, "targetId");

  const { page, limit, skip } = getPagination(options);

  const filter = {
    target_type: targetType,
    target_id: target,
  };

  const [shares, total] = await Promise.all([
    Share.find(filter)
      .populate({
        path: "user",
        select: "display_name avatar account_status",
      })
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),

    Share.countDocuments(filter),
  ]);

  return {
    data: shares,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

// Get the total number of shares for a target.
export async function getShareCount(
  targetType,
  targetId,
) {
  await findSocialTargetOrThrow(targetType, targetId);

  const target = normalizeObjectId(targetId, "targetId");

  return Share.countDocuments({
    target_type: targetType,
    target_id: target,
  });
}



/*
هناك قرار تصميمي مهم هنا: المشاركة (Share) تمثل حدثاً اجتماعياً يمكن احتساب عدد مرات حدوثه، لذلك لن نعاملها مثل الإعجاب أو المفضلة، ولن نضيف عملية حذف مشاركة في هذه المرحلة.

سنبدأ بثلاث عمليات أساسية:
1. createShare — تسجيل مشاركة جديدة.
2. getShares — جلب المشاركات الخاصة بعنصر معين.
3. getShareCount — حساب عدد المشاركات.

ملاحظتان تصميميتان:
- تركنا التحقق من قيمة channel التفصيلية إلى Share Model، الذي يحدد القنوات المقبولة: native, copy_link, whatsapp, facebook, messenger, other.
- لم نضف assertNoBlockBetweenUsers لأن التحقق من الحظر يتطلب تحديد مالك العنصر المستهدف بطريقة تختلف بين Property وService وPost. لا نريد تطبيق تحقق ناقص أو مضلل.
*/
