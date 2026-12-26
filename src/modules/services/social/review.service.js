
import mongoose from "mongoose";

import Review, {
  REVIEW_TARGET_TYPES,
  REVIEW_STATUSES,
} from "../../models/social/review.model.js";

import {
  normalizeObjectId,
  findActiveUserOrThrow,
  findSocialTargetOrThrow,
} from "./social.helpers.js";

import {
  AppError,
  NotFound,
} from "../../../middlewares/errorHandling/appError.js";

const FINAL_REVIEW_STATUSES = new Set([
  "rejected",
]);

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
      "INVALID_PAGINATION"
    );
  }

  return {
    page: parsedPage,
    limit: parsedLimit,
    skip: (parsedPage - 1) * parsedLimit,
  };
};

const validateRating = (rating) => {
  if (
    typeof rating !== "number" ||
    !Number.isInteger(rating) ||
    rating < 1 ||
    rating > 5
  ) {
    throw new AppError(
      400,
      "Rating must be an integer between 1 and 5.",
      "INVALID_REVIEW_RATING"
    );
  }
};

const validateReviewContent = (content) => {
  if (content !== undefined && typeof content !== "string") {
    throw new AppError(
      400,
      "Review content must be a string.",
      "INVALID_REVIEW_CONTENT"
    );
  }

  if (typeof content === "string" && content.length > 2000) {
    throw new AppError(
      400,
      "Review content cannot exceed 2000 characters.",
      "INVALID_REVIEW_CONTENT"
    );
  }
};

const findReviewOrThrow = async (reviewId, options = {}) => {
  const normalizedReviewId = normalizeObjectId(reviewId, "reviewId");

  let query = Review.findById(normalizedReviewId);

  if (options.session) {
    query = query.session(options.session);
  }

  const review = await query;

  if (!review) {
    throw NotFound("Review not found.");
  }

  return review;
};

const assertReviewOwner = (review, userId) => {
  const normalizedUserId = normalizeObjectId(userId, "userId");

  if (!review.user.equals(normalizedUserId)) {
    throw new AppError(
      403,
      "You are not allowed to modify this review.",
      "REVIEW_FORBIDDEN"
    );
  }
};

const handleDuplicateReviewError = (error) => {
  if (error?.code === 11000) {
    throw new AppError(
      409,
      "You have already reviewed this resource.",
      "REVIEW_ALREADY_EXISTS"
    );
  }

  throw error;
};

// -----------------------------------------------------------------------------
// Create Review
// -----------------------------------------------------------------------------

export const createReview = async (
  userId,
  {
    targetType,
    targetId,
    rating,
    content = "",
  } = {}
) => {
  const normalizedUserId = normalizeObjectId(userId, "userId");

  if (!REVIEW_TARGET_TYPES.includes(targetType)) {
    throw new AppError(
      400,
      "Invalid review target type.",
      "INVALID_TARGET_TYPE"
    );
  }

  validateRating(rating);
  validateReviewContent(content);

  await findActiveUserOrThrow(normalizedUserId);

  const normalizedTargetId = normalizeObjectId(
    targetId,
    "targetId"
  );

  if (
    targetType === "User" &&
    normalizedUserId.equals(normalizedTargetId)
  ) {
    throw new AppError(
      400,
      "Users cannot review themselves.",
      "SELF_REVIEW_NOT_ALLOWED"
    );
  }

  await findSocialTargetOrThrow(
    targetType,
    normalizedTargetId
  );

  try {
    return await Review.create({
      user: normalizedUserId,
      targetType,
      targetId: normalizedTargetId,
      rating,
      content,
    });
  } catch (error) {
    handleDuplicateReviewError(error);
  }
};

// -----------------------------------------------------------------------------
// Update Review
// -----------------------------------------------------------------------------

export const updateReview = async (
  reviewId,
  userId,
  {
    rating,
    content,
  } = {}
) => {
  const review = await findReviewOrThrow(reviewId);

  assertReviewOwner(review, userId);

  if (FINAL_REVIEW_STATUSES.has(review.status)) {
    throw new AppError(
      400,
      "This review cannot be edited.",
      "REVIEW_NOT_EDITABLE"
    );
  }

  if (rating === undefined && content === undefined) {
    throw new AppError(
      400,
      "At least one field must be provided.",
      "EMPTY_REVIEW_UPDATE"
    );
  }

  if (rating !== undefined) {
    validateRating(rating);
    review.rating = rating;
  }

  if (content !== undefined) {
    validateReviewContent(content);
    review.content = content;
  }

  if (review.status === "published") {
    review.status = "pending";
  }

  await review.save();

  return review;
};

// -----------------------------------------------------------------------------
// Delete Review
// -----------------------------------------------------------------------------

export const deleteReview = async (reviewId, userId) => {
  const review = await findReviewOrThrow(reviewId);

  assertReviewOwner(review, userId);

  await review.deleteOne();

  return review;
};

// -----------------------------------------------------------------------------
// Update Review Status (Moderation)
// -----------------------------------------------------------------------------

export const updateReviewStatus = async (
  reviewId,
  {
    status,
  } = {}
) => {
  if (!REVIEW_STATUSES.includes(status)) {
    throw new AppError(
      400,
      "Invalid review status.",
      "INVALID_REVIEW_STATUS"
    );
  }

  const review = await findReviewOrThrow(reviewId);

  if (review.status === "rejected" && status !== "rejected") {
    throw new AppError(
      400,
      "Rejected reviews cannot be changed.",
      "REVIEW_STATUS_FINAL"
    );
  }

  review.status = status;

  await review.save();

  return review;
};

// -----------------------------------------------------------------------------
// Get Review By ID
// -----------------------------------------------------------------------------

export const getReviewById = async (reviewId) => {
  const review = await Review.findById(
    normalizeObjectId(reviewId, "reviewId")
  )
    .populate("user")
    .populate("targetId");

  if (!review) {
    throw NotFound("Review not found.");
  }

  return review;
};

// -----------------------------------------------------------------------------
// Get My Reviews
// -----------------------------------------------------------------------------

export const getMyReviews = async (
  userId,
  {
    page = DEFAULT_PAGE,
    limit = DEFAULT_LIMIT,
    status,
  } = {}
) => {
  const normalizedUserId = normalizeObjectId(userId, "userId");

  const pagination = validatePagination(page, limit);

  const filter = {
    user: normalizedUserId,
  };

  if (status !== undefined) {
    if (!REVIEW_STATUSES.includes(status)) {
      throw new AppError(
        400,
        "Invalid review status.",
        "INVALID_REVIEW_STATUS"
      );
    }

    filter.status = status;
  }

  const [reviews, total] = await Promise.all([
    Review.find(filter)
      .populate("targetId")
      .sort({ createdAt: -1, _id: -1 })
      .skip(pagination.skip)
      .limit(pagination.limit),

    Review.countDocuments(filter),
  ]);

  return {
    reviews,
    pagination: {
      page: pagination.page,
      limit: pagination.limit,
      total,
      pages: Math.ceil(total / pagination.limit),
    },
  };
};

// -----------------------------------------------------------------------------
// Get Published Reviews For Target
// -----------------------------------------------------------------------------

export const getTargetReviews = async (
  targetType,
  targetId,
  {
    page = DEFAULT_PAGE,
    limit = DEFAULT_LIMIT,
  } = {}
) => {
  if (!REVIEW_TARGET_TYPES.includes(targetType)) {
    throw new AppError(
      400,
      "Invalid review target type.",
      "INVALID_TARGET_TYPE"
    );
  }

  const normalizedTargetId = normalizeObjectId(
    targetId,
    "targetId"
  );

  const pagination = validatePagination(page, limit);

  const filter = {
    targetType,
    targetId: normalizedTargetId,
    status: "published",
  };

  const [reviews, total] = await Promise.all([
    Review.find(filter)
      .populate("user")
      .sort({ createdAt: -1, _id: -1 })
      .skip(pagination.skip)
      .limit(pagination.limit),

    Review.countDocuments(filter),
  ]);

  return {
    reviews,
    pagination: {
      page: pagination.page,
      limit: pagination.limit,
      total,
      pages: Math.ceil(total / pagination.limit),
    },
  };
};

// -----------------------------------------------------------------------------
// Get Reviews (Moderation)
// -----------------------------------------------------------------------------

export const getReviews = async ({
  page = DEFAULT_PAGE,
  limit = DEFAULT_LIMIT,
  status,
  targetType,
  targetId,
  userId,
  rating,
} = {}) => {
  const pagination = validatePagination(page, limit);

  const filter = {};

  if (status !== undefined) {
    if (!REVIEW_STATUSES.includes(status)) {
      throw new AppError(
        400,
        "Invalid review status.",
        "INVALID_REVIEW_STATUS"
      );
    }

    filter.status = status;
  }

  if (targetType !== undefined) {
    if (!REVIEW_TARGET_TYPES.includes(targetType)) {
      throw new AppError(
        400,
        "Invalid review target type.",
        "INVALID_TARGET_TYPE"
      );
    }

    filter.targetType = targetType;
  }

  if (targetId !== undefined) {
    filter.targetId = normalizeObjectId(targetId, "targetId");
  }

  if (userId !== undefined) {
    filter.user = normalizeObjectId(userId, "userId");
  }

  if (rating !== undefined) {
    validateRating(rating);
    filter.rating = rating;
  }

  const [reviews, total] = await Promise.all([
    Review.find(filter)
      .populate("user")
      .populate("targetId")
      .sort({ createdAt: -1, _id: -1 })
      .skip(pagination.skip)
      .limit(pagination.limit),

    Review.countDocuments(filter),
  ]);

  return {
    reviews,
    pagination: {
      page: pagination.page,
      limit: pagination.limit,
      total,
      pages: Math.ceil(total / pagination.limit),
    },
  };
};


/*
اعتمدت العمليات التالية:
Function	المسؤولية
createReview	إنشاء مراجعة
updateReview	تعديل مراجعة المستخدم
deleteReview	حذف مراجعة المستخدم
updateReviewStatus	إدارة حالة المراجعة بواسطة المشرف
getReviewById	جلب مراجعة واحدة
getMyReviews	جلب مراجعات المستخدم
getTargetReviews	جلب المراجعات المنشورة لمورد معين
getReviews	جلب المراجعات لأغراض الإدارة والإشراف

قرار تصميمي: عندما يعدّل المستخدم مراجعة منشورة، نعيد حالتها إلى pending حتى تمر مجدداً بعملية المراجعة والإشراف.

ملاحظات تصميمية مهمة
1. Unique Review: نعتمد على الفهرس الفريد في قاعدة البيانات لمنع المراجعات المكررة، ونعيد خطأ 409 REVIEW_ALREADY_EXISTS عند حدوث تعارض.
2. Self Review: نتحقق من عدم مراجعة المستخدم لنفسه قبل الإنشاء، مع بقاء حماية الـ Model كطبقة إضافية.
3. Moderation: لا يستطيع المستخدم تحديد status عند إنشاء المراجعة أو تعديلها؛ حالة المراجعة يديرها مسار الإشراف.
4. Authorization: updateReviewStatus مخصصة للمشرفين، ويجب حماية مسارها باستخدام Middleware للصلاحيات.
5. Published Reviews: getTargetReviews لا يعرض إلا المراجعات المنشورة، بينما getReviews مخصصة للإدارة وتعرض جميع الحالات حسب الفلاتر.
ملاحظة: اعتبرت rejected حالة نهائية لا يمكن تعديلها لاحقاً. يمكن تغيير هذه السياسة إذا أردنا السماح بإعادة المراجعة بعد الرفض، لكن الأفضل تثبيت سياسة واضحة قبل بناء الاختبارات.

*/
