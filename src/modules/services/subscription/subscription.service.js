
import mongoose from "mongoose";

import Subscription from "../../models/subscription/subscription.model.js";
import SubscriptionPlan from "../../models/subscription/subscriptionPlan.model.js";
import User from "../../models/personas/users/user/user.model.js";

import {
  SUBSCRIPTION_SOURCES,
  SUBSCRIPTION_STATUSES,
} from "../../models/subscription/subscription.constants.js";

import {
  buildSubscriptionEntitlementsSnapshot,
  cloneLocalizedValue,
} from "./subscriptionSnapshot.service.js";

import { hasStaffPermission } from "../personas/staff/staffPermission.service.js";

import {
  AppError,
  NotFound,
} from "../../../middlewares/errorHandling/appError.js";

const STAFF_PERMISSIONS = Object.freeze({
  VIEW: "subscription.view",
  GRANT: "subscription.grant",
  CANCEL: "subscription.cancel",
});

const TERMINAL_STATUSES = Object.freeze([
  SUBSCRIPTION_STATUSES.EXPIRED,
  SUBSCRIPTION_STATUSES.CANCELLED,
  SUBSCRIPTION_STATUSES.REFUNDED,
]);

const LIFECYCLE_BATCH_SIZE = 100;

// --------------------------------------------------
// General Helpers
// --------------------------------------------------

function normalizeId(value) {
  if (value == null || value === "") {
    return null;
  }

  return String(value._id ?? value);
}

function assertValidObjectId(value, field) {
  const id = normalizeId(value);

  if (!id || !mongoose.isValidObjectId(id)) {
    throw new AppError(
      400,
      `A valid ${field} reference is required.`,
      "INVALID_REFERENCE",
      { field },
    );
  }

  return id;
}

function assertValidDate(value, field = "now") {
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) {
    throw new AppError(
      400,
      `A valid ${field} date is required.`,
      "INVALID_DATE",
      { field },
    );
  }

  return value;
}

function normalizeReason(reason) {
  if (typeof reason !== "string") {
    throw new AppError(
      400,
      "A valid reason is required.",
      "INVALID_SUBSCRIPTION_REASON",
    );
  }

  const normalized = reason.trim();

  if (!normalized || normalized.length > 1000) {
    throw new AppError(
      400,
      "The reason must contain between 1 and 1000 characters.",
      "INVALID_SUBSCRIPTION_REASON",
    );
  }

  return normalized;
}

function assertBatchSize(batchSize) {
  if (!Number.isSafeInteger(batchSize) || batchSize <= 0) {
    throw new AppError(
      400,
      "The batch size must be a positive safe integer.",
      "INVALID_BATCH_SIZE",
    );
  }

  return batchSize;
}

async function assertStaffPermission(staffId, permission) {
  const allowed = await hasStaffPermission(staffId, permission);

  if (!allowed) {
    throw new AppError(
      403,
      "You do not have permission to perform this subscription operation.",
      "INSUFFICIENT_STAFF_PERMISSION",
      { permission },
    );
  }
}

function applySession(query, session) {
  if (session && typeof query.session === "function") {
    return query.session(session);
  }

  return query;
}

function isLifetimeGrantDuplicateError(error) {
  return (
    error?.code === 11000 &&
    (error?.keyPattern?.user_id === 1 ||
      error?.keyValue?.user_id !== undefined)
  );
}

function buildPlanSnapshot(plan) {
  return {
    plan_id: normalizeId(plan._id),
    category_id: normalizeId(plan.category_id),
    name: cloneLocalizedValue(plan.name),
    slug: plan.slug,
    description: cloneLocalizedValue(plan.description),
    is_admin_only: true,
    pricing: null,
  };
}

// --------------------------------------------------
// Admin Lifetime Grant
// --------------------------------------------------

export async function grantLifetimeSubscription({
  userId,
  planId,
  staffId,
  reason,
  now = new Date(),
} = {}) {
  const normalizedUserId = assertValidObjectId(userId, "userId");
  const normalizedPlanId = assertValidObjectId(planId, "planId");
  const normalizedStaffId = assertValidObjectId(staffId, "staffId");

  const normalizedReason = normalizeReason(reason);
  const grantedAt = assertValidDate(now);

  await assertStaffPermission(
    normalizedStaffId,
    STAFF_PERMISSIONS.GRANT,
  );

  const session = await mongoose.startSession();

  let createdSubscription = null;

  try {
    await session.withTransaction(async () => {
      const userQuery = applySession(
        User.findById(normalizedUserId),
        session,
      );

      const user = await userQuery;

      if (!user) {
        throw NotFound("The target user was not found.");
      }

      if (
        !["active", "suspended", "restricted"].includes(
          user.account_status,
        ) ||
        user.deleted_at != null
      ) {
        throw new AppError(
          400,
          "The target user is not eligible for a lifetime subscription.",
          "USER_NOT_ELIGIBLE_FOR_LIFETIME_SUBSCRIPTION",
        );
      }

      const planQuery = applySession(
        SubscriptionPlan.findById(normalizedPlanId),
        session,
      );

      const plan = await planQuery;

      if (!plan) {
        throw NotFound("The subscription plan was not found.");
      }

      if (!plan.is_active) {
        throw new AppError(
          400,
          "The subscription plan is inactive.",
          "INACTIVE_SUBSCRIPTION_PLAN",
        );
      }

      if (plan.is_admin_only !== true) {
        throw new AppError(
          400,
          "Lifetime subscriptions require an admin-only plan.",
          "SUBSCRIPTION_PLAN_NOT_ADMIN_ONLY",
        );
      }

      const existingQuery = applySession(
        Subscription.findOne({
          user_id: normalizedUserId,
          source: SUBSCRIPTION_SOURCES.ADMIN_GRANT,
          status: {
            $in: [
              SUBSCRIPTION_STATUSES.ACTIVE,
              SUBSCRIPTION_STATUSES.SCHEDULED,
            ],
          },
        }).select("_id"),
        session,
      );

      const existingSubscription = await existingQuery;

      if (existingSubscription) {
        throw new AppError(
          409,
          "The user already has an active or scheduled lifetime subscription.",
          "LIFETIME_SUBSCRIPTION_ALREADY_EXISTS",
        );
      }

      const entitlementsSnapshot =
        await buildSubscriptionEntitlementsSnapshot(plan, session);

      const subscriptionData = {
        user_id: normalizedUserId,
        plan_id: normalizeId(plan._id),
        invoice_id: null,
        source: SUBSCRIPTION_SOURCES.ADMIN_GRANT,
        status: SUBSCRIPTION_STATUSES.ACTIVE,
        starts_at: grantedAt,
        expires_at: null,
        activated_at: grantedAt,

        plan_snapshot: buildPlanSnapshot(plan),

        entitlements_snapshot: entitlementsSnapshot,

        grant: {
          granted_by_staff_id: normalizedStaffId,
          granted_at: grantedAt,
          reason: normalizedReason,
        },
      };

      const [subscription] = await Subscription.create(
        [subscriptionData],
        { session },
      );

      createdSubscription = subscription;
    });

    return createdSubscription;
  } catch (error) {
    if (isLifetimeGrantDuplicateError(error)) {
      throw new AppError(
        409,
        "The user already has an active or scheduled lifetime subscription.",
        "LIFETIME_SUBSCRIPTION_ALREADY_EXISTS",
      );
    }

    throw error;
  } finally {
    await session.endSession();
  }
}

// --------------------------------------------------
// Subscription Cancellation
// --------------------------------------------------

export async function cancelSubscription({
  subscriptionId,
  staffId,
  reason,
  now = new Date(),
} = {}) {
  const normalizedSubscriptionId = assertValidObjectId(
    subscriptionId,
    "subscriptionId",
  );

  const normalizedStaffId = assertValidObjectId(staffId, "staffId");

  const normalizedReason = normalizeReason(reason);
  const cancelledAt = assertValidDate(now);

  await assertStaffPermission(
    normalizedStaffId,
    STAFF_PERMISSIONS.CANCEL,
  );

  const subscription = await Subscription.findById(
    normalizedSubscriptionId,
  ).select("_id status");

  if (!subscription) {
    throw NotFound("The subscription was not found.");
  }

  const cancellableStatuses = [
    SUBSCRIPTION_STATUSES.ACTIVE,
    SUBSCRIPTION_STATUSES.SCHEDULED,
  ];

  if (!cancellableStatuses.includes(subscription.status)) {
    throw new AppError(
      409,
      "This subscription cannot be cancelled.",
      "SUBSCRIPTION_NOT_CANCELLABLE",
      { status: subscription.status },
    );
  }

  const cancelledSubscription =
    await Subscription.findOneAndUpdate(
      {
        _id: normalizedSubscriptionId,
        status: {
          $in: cancellableStatuses,
        },
      },
      {
        $set: {
          status: SUBSCRIPTION_STATUSES.CANCELLED,
          cancellation: {
            cancelled_by_staff_id: normalizedStaffId,
            cancelled_at: cancelledAt,
            reason: normalizedReason,
          },
        },
      },
      {
        new: true,
        runValidators: true,
      },
    );

  if (!cancelledSubscription) {
    throw new AppError(
      409,
      "The subscription status changed and it can no longer be cancelled.",
      "SUBSCRIPTION_NOT_CANCELLABLE",
    );
  }

  return cancelledSubscription;
}

// --------------------------------------------------
// Self-Service Queries
// --------------------------------------------------

export async function getMySubscriptions(userId) {
  const normalizedUserId = assertValidObjectId(userId, "userId");

  return Subscription.find({
    user_id: normalizedUserId,
  }).sort({
    createdAt: -1,
  });
}

export async function getMyActiveSubscriptions(userId) {
  const normalizedUserId = assertValidObjectId(userId, "userId");

  return Subscription.find({
    user_id: normalizedUserId,
    status: SUBSCRIPTION_STATUSES.ACTIVE,
  }).sort({
    createdAt: -1,
  });
}

export async function getMyScheduledSubscriptions(userId) {
  const normalizedUserId = assertValidObjectId(userId, "userId");

  return Subscription.find({
    user_id: normalizedUserId,
    status: SUBSCRIPTION_STATUSES.SCHEDULED,
  }).sort({
    starts_at: 1,
  });
}

export async function getMySubscriptionHistory(userId) {
  const normalizedUserId = assertValidObjectId(userId, "userId");

  return Subscription.find({
    user_id: normalizedUserId,
    status: {
      $in: TERMINAL_STATUSES,
    },
  }).sort({
    createdAt: -1,
  });
}

// --------------------------------------------------
// Administrative Queries
// --------------------------------------------------

export async function getSubscriptionById(
  subscriptionId,
  staffId,
) {
  const normalizedSubscriptionId = assertValidObjectId(
    subscriptionId,
    "subscriptionId",
  );

  const normalizedStaffId = assertValidObjectId(staffId, "staffId");

  await assertStaffPermission(
    normalizedStaffId,
    STAFF_PERMISSIONS.VIEW,
  );

  const subscription = await Subscription.findById(
    normalizedSubscriptionId,
  );

  if (!subscription) {
    throw NotFound("The subscription was not found.");
  }

  return subscription;
}

export async function getUserSubscriptions(userId, staffId) {
  const normalizedUserId = assertValidObjectId(userId, "userId");
  const normalizedStaffId = assertValidObjectId(staffId, "staffId");

  await assertStaffPermission(
    normalizedStaffId,
    STAFF_PERMISSIONS.VIEW,
  );

  return Subscription.find({
    user_id: normalizedUserId,
  }).sort({
    createdAt: -1,
  });
}

export async function getActiveSubscriptions(staffId) {
  const normalizedStaffId = assertValidObjectId(staffId, "staffId");

  await assertStaffPermission(
    normalizedStaffId,
    STAFF_PERMISSIONS.VIEW,
  );

  return Subscription.find({
    status: SUBSCRIPTION_STATUSES.ACTIVE,
  }).sort({
    createdAt: -1,
  });
}

export async function getScheduledSubscriptions(staffId) {
  const normalizedStaffId = assertValidObjectId(staffId, "staffId");

  await assertStaffPermission(
    normalizedStaffId,
    STAFF_PERMISSIONS.VIEW,
  );

  return Subscription.find({
    status: SUBSCRIPTION_STATUSES.SCHEDULED,
  }).sort({
    starts_at: 1,
  });
}

export async function getSubscriptionHistory(userId, staffId) {
  const normalizedUserId = assertValidObjectId(userId, "userId");
  const normalizedStaffId = assertValidObjectId(staffId, "staffId");

  await assertStaffPermission(
    normalizedStaffId,
    STAFF_PERMISSIONS.VIEW,
  );

  return Subscription.find({
    user_id: normalizedUserId,
    status: {
      $in: TERMINAL_STATUSES,
    },
  }).sort({
    createdAt: -1,
  });
}

// --------------------------------------------------
// System Lifecycle Jobs
// --------------------------------------------------

async function processLifecycleBatch({
  filter,
  sort,
  update,
  batchSize,
}) {
  let processedCount = 0;

  while (true) {
    const candidates = await Subscription.find(filter)
      .select("_id")
      .sort(sort)
      .limit(batchSize)
      .lean();

    if (candidates.length === 0) {
      break;
    }

    let batchProcessedCount = 0;

    for (const candidate of candidates) {
      const result = await Subscription.findOneAndUpdate(
        {
          _id: candidate._id,
          ...filter,
        },
        update,
        {
          new: true,
          runValidators: true,
        },
      );

      if (result) {
        batchProcessedCount += 1;
      }
    }

    processedCount += batchProcessedCount;

    if (batchProcessedCount === 0) {
      break;
    }
  }

  return processedCount;
}

export async function activateScheduledSubscriptions({
  batchSize = LIFECYCLE_BATCH_SIZE,
  now = new Date(),
} = {}) {
  const normalizedBatchSize = assertBatchSize(batchSize);
  const activationDate = assertValidDate(now);

  return processLifecycleBatch({
    filter: {
      status: SUBSCRIPTION_STATUSES.SCHEDULED,
      starts_at: {
        $lte: activationDate,
      },
    },

    sort: {
      starts_at: 1,
      _id: 1,
    },

    update: {
      $set: {
        status: SUBSCRIPTION_STATUSES.ACTIVE,
        activated_at: activationDate,
      },
    },

    batchSize: normalizedBatchSize,
  });
}

export async function expireActiveSubscriptions({
  batchSize = LIFECYCLE_BATCH_SIZE,
  now = new Date(),
} = {}) {
  const normalizedBatchSize = assertBatchSize(batchSize);
  const expirationDate = assertValidDate(now);

  return processLifecycleBatch({
    filter: {
      status: SUBSCRIPTION_STATUSES.ACTIVE,
      expires_at: {
        $lte: expirationDate,
      },
    },

    sort: {
      expires_at: 1,
      _id: 1,
    },

    update: {
      $set: {
        status: SUBSCRIPTION_STATUSES.EXPIRED,
      },
    },

    batchSize: normalizedBatchSize,
  });
}

// --------------------------------------------------
// Default Export
// --------------------------------------------------

const subscriptionService = {
  grantLifetimeSubscription,
  cancelSubscription,

  getMySubscriptions,
  getMyActiveSubscriptions,
  getMyScheduledSubscriptions,
  getMySubscriptionHistory,

  getSubscriptionById,
  getUserSubscriptions,
  getActiveSubscriptions,
  getScheduledSubscriptions,
  getSubscriptionHistory,

  activateScheduledSubscriptions,
  expireActiveSubscriptions,
};

export default subscriptionService;
