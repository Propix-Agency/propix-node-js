
import mongoose from "mongoose";

import Notification from "../../models/notification/notification.model.js";
import UserSetting from "../../models/personas/users/user/user.setting.js";

import {
  AppError,
  NotFound,
} from "../../../middlewares/errorHandling/appError.js";

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

const fail = (status, message, code, details) => {
  throw new AppError(status, message, code, details);
};

// Validate MongoDB ObjectId references.
const assertValidObjectId = (value, field) => {
  if (!mongoose.isObjectIdOrHexString(value)) {
    fail(
      400,
      `Invalid ${field}.`,
      "INVALID_REFERENCE",
      { field },
    );
  }
};

// Validate pagination values.
const normalizePagination = (page, limit) => {
  const normalizedPage = Number(page);
  const normalizedLimit = Number(limit);

  if (
    !Number.isInteger(normalizedPage) ||
    normalizedPage < 1
  ) {
    fail(
      400,
      "Page must be a positive integer.",
      "INVALID_PAGE",
      { field: "page" },
    );
  }

  if (
    !Number.isInteger(normalizedLimit) ||
    normalizedLimit < 1 ||
    normalizedLimit > MAX_LIMIT
  ) {
    fail(
      400,
      `Limit must be between 1 and ${MAX_LIMIT}.`,
      "INVALID_LIMIT",
      { field: "limit", maximum: MAX_LIMIT },
    );
  }

  return {
    page: normalizedPage,
    limit: normalizedLimit,
    skip: (normalizedPage - 1) * normalizedLimit,
  };
};

/**
 * Create a notification for a user.
 *
 * Returns null when the user's notification preferences
 * disable all notifications or the requested notification type.
 */
export const createNotification = async ({
  userId,
  type,
  title,
  body,
  entityType,
  entityId,
}) => {
  assertValidObjectId(userId, "userId");

  // Load the user's notification preferences.
  const settings = await UserSetting.findOne({
    user_id: userId,
  }).select("notifications");

  const preferences = settings?.notifications;

  // Respect the global notification preference.
  if (preferences?.enabled === false) {
    return null;
  }

  // Respect the preference for the requested notification type.
  if (preferences?.types?.[type] === false) {
    return null;
  }

  const notification = new Notification({
    user_id: userId,
    type,
    title,
    body,
    ...(entityType !== undefined && {
      entity_type: entityType,
    }),
    ...(entityId !== undefined && {
      entity_id: entityId,
    }),
  });

  await notification.save();

  return notification;
};

/**
 * Retrieve a user's notifications with pagination.
 */
export const getUserNotifications = async ({
  userId,
  page = DEFAULT_PAGE,
  limit = DEFAULT_LIMIT,
  isRead,
}) => {
  assertValidObjectId(userId, "userId");

  const pagination = normalizePagination(page, limit);

  if (isRead !== undefined && typeof isRead !== "boolean") {
    fail(
      400,
      "isRead must be a boolean.",
      "INVALID_READ_STATUS",
      { field: "isRead" },
    );
  }

  const filter = {
    user_id: userId,
  };

  if (isRead !== undefined) {
    filter.is_read = isRead;
  }

  const [notifications, total] = await Promise.all([
    Notification.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(pagination.skip)
      .limit(pagination.limit),

    Notification.countDocuments(filter),
  ]);

  const totalPages = Math.ceil(total / pagination.limit);

  return {
    notifications,
    pagination: {
      page: pagination.page,
      limit: pagination.limit,
      total,
      totalPages,
      hasNextPage: pagination.page < totalPages,
      hasPreviousPage: pagination.page > 1,
    },
  };
};

/**
 * Retrieve one notification belonging to a specific user.
 */
export const getNotificationById = async (
  userId,
  notificationId,
) => {
  assertValidObjectId(userId, "userId");
  assertValidObjectId(notificationId, "notificationId");

  const notification = await Notification.findOne({
    _id: notificationId,
    user_id: userId,
  });

  if (!notification) {
    throw NotFound("Notification not found.");
  }

  return notification;
};

/**
 * Mark one notification as read.
 *
 * The operation is idempotent: an already-read notification
 * is returned without changing its original read_at value.
 */
export const markNotificationAsRead = async (
  userId,
  notificationId,
) => {
  assertValidObjectId(userId, "userId");
  assertValidObjectId(notificationId, "notificationId");

  const notification = await Notification.findOneAndUpdate(
    {
      _id: notificationId,
      user_id: userId,
      is_read: false,
    },
    {
      $set: {
        is_read: true,
        read_at: new Date(),
      },
    },
    {
      returnDocument: "after",
      runValidators: true,
    },
  );

  if (notification) {
    return notification;
  }

  // Distinguish an already-read notification from a missing one.
  return getNotificationById(userId, notificationId);
};

/**
 * Mark all unread notifications belonging to a user as read.
 */
export const markAllNotificationsAsRead = async (userId) => {
  assertValidObjectId(userId, "userId");

  const result = await Notification.updateMany(
    {
      user_id: userId,
      is_read: false,
    },
    {
      $set: {
        is_read: true,
        read_at: new Date(),
      },
    },
    {
      runValidators: true,
    },
  );

  return result.modifiedCount;
};

/**
 * Count unread notifications belonging to a user.
 */
export const getUnreadNotificationCount = async (userId) => {
  assertValidObjectId(userId, "userId");

  return Notification.countDocuments({
    user_id: userId,
    is_read: false,
  });
};

export default {
  createNotification,
  getUserNotifications,
  getNotificationById,
  markNotificationAsRead,
  markAllNotificationsAsRead,
  getUnreadNotificationCount,
};
