import mongoose from "mongoose";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  SUBSCRIPTION_SOURCES,
  SUBSCRIPTION_STATUSES,
} from "../../models/subscription/subscription.constants.js";

const {
  subscriptionFindById,
  subscriptionFindOne,
  subscriptionFindOneAndUpdate,
  subscriptionFind,
  subscriptionCreate,

  planFindById,
  userFindById,
  entitlementSnapshot,

  permissionCheck,
} = vi.hoisted(() => ({
  subscriptionFindById: vi.fn(),
  subscriptionFindOne: vi.fn(),
  subscriptionFindOneAndUpdate: vi.fn(),
  subscriptionFind: vi.fn(),
  subscriptionCreate: vi.fn(),

  planFindById: vi.fn(),
  userFindById: vi.fn(),
  entitlementSnapshot: vi.fn(),

  permissionCheck: vi.fn(),
}));

vi.mock("../../models/subscription/subscription.model.js", () => ({
  default: {
    findById: subscriptionFindById,
    findOne: subscriptionFindOne,
    findOneAndUpdate: subscriptionFindOneAndUpdate,
    find: subscriptionFind,
    create: subscriptionCreate,
  },
}));

vi.mock("../../models/subscription/subscriptionPlan.model.js", () => ({
  default: {
    findById: planFindById,
  },
}));

vi.mock("../../models/personas/users/user/user.model.js", () => ({
  default: {
    findById: userFindById,
  },
}));

vi.mock("./subscriptionSnapshot.service.js", () => ({
  buildSubscriptionEntitlementsSnapshot: entitlementSnapshot,

  cloneLocalizedValue: vi.fn((value) => {
    if (value == null) return null;

    if (value instanceof Map) {
      return Object.fromEntries(value.entries());
    }

    if (typeof value === "object" && !Array.isArray(value)) {
      return { ...value };
    }

    return value;
  }),
}));

vi.mock("../personas/staff/staffPermission.service.js", () => ({
  hasStaffPermission: permissionCheck,
}));

import {
  activateScheduledSubscriptions,
  cancelSubscription,
  expireActiveSubscriptions,
  getActiveSubscriptions,
  getMyActiveSubscriptions,
  getMyScheduledSubscriptions,
  getMySubscriptionHistory,
  getMySubscriptions,
  getScheduledSubscriptions,
  getSubscriptionById,
  getSubscriptionHistory,
  getUserSubscriptions,
  grantLifetimeSubscription,
} from "./subscription.service.js";

// --------------------------------------------------
// Constants
// --------------------------------------------------

const USER_ID = "650000000000000000000001";
const PLAN_ID = "650000000000000000000002";
const STAFF_ID = "650000000000000000000003";
const SUBSCRIPTION_ID = "650000000000000000000004";
const CATEGORY_ID = "650000000000000000000005";
const ENTITLEMENT_ID = "650000000000000000000006";

const NOW = new Date("2026-12-26T12:00:00.000Z");

const PLAN = {
  _id: PLAN_ID,
  category_id: CATEGORY_ID,
  name: {
    en: "Lifetime Premium",
    ar: "اشتراك مميز مدى الحياة",
  },
  slug: "lifetime-premium",
  description: {
    en: "Lifetime premium access.",
    ar: "وصول مميز مدى الحياة.",
  },
  is_active: true,
  is_admin_only: true,
  pricing_id: null,
  entitlements: [],
};

const USER = {
  _id: USER_ID,
  account_status: "active",
  deleted_at: null,
};

const CREATED_SUBSCRIPTION = {
  _id: SUBSCRIPTION_ID,
  user_id: USER_ID,
  plan_id: PLAN_ID,
  source: SUBSCRIPTION_SOURCES.ADMIN_GRANT,
  status: SUBSCRIPTION_STATUSES.ACTIVE,
};

// --------------------------------------------------
// Helpers
// --------------------------------------------------

function createSession() {
  return {
    withTransaction: vi.fn(async (callback) => callback()),
    endSession: vi.fn().mockResolvedValue(undefined),
  };
}

function sessionQuery(value) {
  return {
    session: vi.fn().mockResolvedValue(value),
  };
}

function createSelectQuery(value) {
  return {
    select: vi.fn().mockReturnValue(sessionQuery(value)),
  };
}

function createSortQuery(value) {
  return {
    sort: vi.fn().mockResolvedValue(value),
  };
}

function createFindByIdQuery(value) {
  return {
    select: vi.fn().mockResolvedValue(value),
  };
}

function createLifecycleQuery(candidates) {
  const query = {
    select: vi.fn(),
    sort: vi.fn(),
    limit: vi.fn(),
    lean: vi.fn(),
  };

  query.select.mockReturnValue(query);
  query.sort.mockReturnValue(query);
  query.limit.mockReturnValue(query);
  query.lean.mockResolvedValue(candidates);

  return query;
}

function expectDomainError(promise, statusCode, code) {
  return expect(promise).rejects.toMatchObject({
    statusCode,
    code,
  });
}

function mockGrantQueries({
  user = USER,
  plan = PLAN,
  existingSubscription = null,
} = {}) {
  userFindById.mockReturnValue(sessionQuery(user));

  planFindById.mockReturnValue(sessionQuery(plan));

  subscriptionFindOne.mockReturnValue(createSelectQuery(existingSubscription));

  entitlementSnapshot.mockResolvedValue([]);
}

function mockStaffPermission(allowed = true) {
  permissionCheck.mockResolvedValue(allowed);
}

// --------------------------------------------------
// Setup
// --------------------------------------------------

let session;

beforeEach(() => {
  vi.clearAllMocks();

  session = createSession();

  vi.spyOn(mongoose, "startSession").mockResolvedValue(session);

  mockStaffPermission(true);

  subscriptionFindById.mockReset();
  subscriptionFindOne.mockReset();
  subscriptionFindOneAndUpdate.mockReset();
  subscriptionFind.mockReset();
  subscriptionCreate.mockReset();

  userFindById.mockReset();
  planFindById.mockReset();
  entitlementSnapshot.mockReset();

  subscriptionCreate.mockResolvedValue([CREATED_SUBSCRIPTION]);

  subscriptionFindOneAndUpdate.mockResolvedValue(
    CREATED_SUBSCRIPTION,
  );
});

// ==================================================
// Admin Lifetime Grant
// ==================================================

describe("grantLifetimeSubscription", () => {
  it("creates an active lifetime subscription for an eligible user", async () => {
    mockGrantQueries();

    const result = await grantLifetimeSubscription({
      userId: USER_ID,
      planId: PLAN_ID,
      staffId: STAFF_ID,
      reason: "Customer loyalty reward.",
      now: NOW,
    });

    expect(result).toBe(CREATED_SUBSCRIPTION);

    expect(permissionCheck).toHaveBeenCalledWith(
      STAFF_ID,
      "subscription.grant",
    );

    expect(userFindById).toHaveBeenCalledWith(USER_ID);
    expect(planFindById).toHaveBeenCalledWith(PLAN_ID);

    expect(subscriptionFindOne).toHaveBeenCalledWith({
      user_id: USER_ID,
      source: SUBSCRIPTION_SOURCES.ADMIN_GRANT,
      status: {
        $in: [SUBSCRIPTION_STATUSES.ACTIVE, SUBSCRIPTION_STATUSES.SCHEDULED],
      },
    });

    expect(entitlementSnapshot).toHaveBeenCalledWith(PLAN, expect.any(Object));

    const [documents, options] = subscriptionCreate.mock.calls[0];

    expect(documents).toHaveLength(1);
    expect(options).toHaveProperty("session");

    expect(documents[0]).toMatchObject({
      user_id: USER_ID,
      plan_id: PLAN_ID,
      invoice_id: null,
      source: SUBSCRIPTION_SOURCES.ADMIN_GRANT,
      status: SUBSCRIPTION_STATUSES.ACTIVE,
      starts_at: NOW,
      expires_at: null,
      activated_at: NOW,

      plan_snapshot: {
        plan_id: PLAN_ID,
        category_id: CATEGORY_ID,
        slug: PLAN.slug,
        is_admin_only: true,
        pricing: null,
      },

      grant: {
        granted_by_staff_id: STAFF_ID,
        granted_at: NOW,
        reason: "Customer loyalty reward.",
      },
    });

    

    expect(session.withTransaction).toHaveBeenCalledOnce();
    expect(session.endSession).toHaveBeenCalledOnce();
  });

  it("trims the grant reason before saving it", async () => {
    mockGrantQueries();

    await grantLifetimeSubscription({
      userId: USER_ID,
      planId: PLAN_ID,
      staffId: STAFF_ID,
      reason: "  Loyalty reward.  ",
      now: NOW,
    });

    const [documents] = subscriptionCreate.mock.calls[0];

    expect(documents[0].grant.reason).toBe("Loyalty reward.");
  });

  it("allows suspended users", async () => {
    mockGrantQueries({
      user: {
        ...USER,
        account_status: "suspended",
      },
    });

    await expect(
      grantLifetimeSubscription({
        userId: USER_ID,
        planId: PLAN_ID,
        staffId: STAFF_ID,
        reason: "Administrative grant.",
        now: NOW,
      }),
    ).resolves.toBe(CREATED_SUBSCRIPTION);
  });

  it("allows restricted users", async () => {
    mockGrantQueries({
      user: {
        ...USER,
        account_status: "restricted",
      },
    });

    await expect(
      grantLifetimeSubscription({
        userId: USER_ID,
        planId: PLAN_ID,
        staffId: STAFF_ID,
        reason: "Administrative grant.",
        now: NOW,
      }),
    ).resolves.toBe(CREATED_SUBSCRIPTION);
  });

  it("rejects an invalid user ID", async () => {
    await expectDomainError(
      grantLifetimeSubscription({
        userId: "invalid",
        planId: PLAN_ID,
        staffId: STAFF_ID,
        reason: "Administrative grant.",
        now: NOW,
      }),
      400,
      "INVALID_REFERENCE",
    );

    expect(permissionCheck).not.toHaveBeenCalled();
  });

  it("rejects an invalid plan ID", async () => {
    await expectDomainError(
      grantLifetimeSubscription({
        userId: USER_ID,
        planId: "invalid",
        staffId: STAFF_ID,
        reason: "Administrative grant.",
        now: NOW,
      }),
      400,
      "INVALID_REFERENCE",
    );
  });

  it("rejects an invalid staff ID", async () => {
    await expectDomainError(
      grantLifetimeSubscription({
        userId: USER_ID,
        planId: PLAN_ID,
        staffId: "invalid",
        reason: "Administrative grant.",
        now: NOW,
      }),
      400,
      "INVALID_REFERENCE",
    );
  });

  it("rejects an empty reason", async () => {
    await expectDomainError(
      grantLifetimeSubscription({
        userId: USER_ID,
        planId: PLAN_ID,
        staffId: STAFF_ID,
        reason: "   ",
        now: NOW,
      }),
      400,
      "INVALID_SUBSCRIPTION_REASON",
    );
  });

  it("rejects a reason longer than 1000 characters", async () => {
    await expectDomainError(
      grantLifetimeSubscription({
        userId: USER_ID,
        planId: PLAN_ID,
        staffId: STAFF_ID,
        reason: "a".repeat(1001),
        now: NOW,
      }),
      400,
      "INVALID_SUBSCRIPTION_REASON",
    );
  });

  it("rejects an invalid date", async () => {
    await expectDomainError(
      grantLifetimeSubscription({
        userId: USER_ID,
        planId: PLAN_ID,
        staffId: STAFF_ID,
        reason: "Administrative grant.",
        now: "2026-12-26",
      }),
      400,
      "INVALID_DATE",
    );
  });

  it("rejects granting without staff permission", async () => {
    mockStaffPermission(false);

    await expectDomainError(
      grantLifetimeSubscription({
        userId: USER_ID,
        planId: PLAN_ID,
        staffId: STAFF_ID,
        reason: "Administrative grant.",
        now: NOW,
      }),
      403,
      "INSUFFICIENT_STAFF_PERMISSION",
    );

    expect(mongoose.startSession).not.toHaveBeenCalled();
  });

  it("rejects a missing target user", async () => {
    mockGrantQueries({ user: null });

    await expect(
      grantLifetimeSubscription({
        userId: USER_ID,
        planId: PLAN_ID,
        staffId: STAFF_ID,
        reason: "Administrative grant.",
        now: NOW,
      }),
    ).rejects.toMatchObject({
      statusCode: 404,
    });

    expect(subscriptionCreate).not.toHaveBeenCalled();
  });

  it.each([
    ["deactivated", null],
    ["active", NOW],
    ["suspended", NOW],
    ["restricted", NOW],
  ])(
    "rejects an ineligible user with account status %s and deleted_at %s",
    async (accountStatus, deletedAt) => {
      mockGrantQueries({
        user: {
          ...USER,
          account_status: accountStatus,
          deleted_at: deletedAt,
        },
      });

      await expectDomainError(
        grantLifetimeSubscription({
          userId: USER_ID,
          planId: PLAN_ID,
          staffId: STAFF_ID,
          reason: "Administrative grant.",
          now: NOW,
        }),
        400,
        "USER_NOT_ELIGIBLE_FOR_LIFETIME_SUBSCRIPTION",
      );

      expect(subscriptionCreate).not.toHaveBeenCalled();
    },
  );

  it("rejects a missing subscription plan", async () => {
    mockGrantQueries({ plan: null });

    await expect(
      grantLifetimeSubscription({
        userId: USER_ID,
        planId: PLAN_ID,
        staffId: STAFF_ID,
        reason: "Administrative grant.",
        now: NOW,
      }),
    ).rejects.toMatchObject({
      statusCode: 404,
    });

    expect(subscriptionCreate).not.toHaveBeenCalled();
  });

  it("rejects an inactive subscription plan", async () => {
    mockGrantQueries({
      plan: {
        ...PLAN,
        is_active: false,
      },
    });

    await expectDomainError(
      grantLifetimeSubscription({
        userId: USER_ID,
        planId: PLAN_ID,
        staffId: STAFF_ID,
        reason: "Administrative grant.",
        now: NOW,
      }),
      400,
      "INACTIVE_SUBSCRIPTION_PLAN",
    );

    expect(subscriptionCreate).not.toHaveBeenCalled();
  });

  it("rejects a commercial subscription plan", async () => {
    mockGrantQueries({
      plan: {
        ...PLAN,
        is_admin_only: false,
        pricing_id: "650000000000000000000007",
      },
    });

    await expectDomainError(
      grantLifetimeSubscription({
        userId: USER_ID,
        planId: PLAN_ID,
        staffId: STAFF_ID,
        reason: "Administrative grant.",
        now: NOW,
      }),
      400,
      "SUBSCRIPTION_PLAN_NOT_ADMIN_ONLY",
    );

    expect(subscriptionCreate).not.toHaveBeenCalled();
  });

  it("rejects an existing active lifetime grant", async () => {
    mockGrantQueries({
      existingSubscription: {
        _id: SUBSCRIPTION_ID,
      },
    });

    await expectDomainError(
      grantLifetimeSubscription({
        userId: USER_ID,
        planId: PLAN_ID,
        staffId: STAFF_ID,
        reason: "Administrative grant.",
        now: NOW,
      }),
      409,
      "LIFETIME_SUBSCRIPTION_ALREADY_EXISTS",
    );

    expect(subscriptionCreate).not.toHaveBeenCalled();
  });

  it("rejects a duplicate-key race on the lifetime grant index", async () => {
    mockGrantQueries();

    subscriptionCreate.mockRejectedValue(
      Object.assign(new Error("Duplicate key."), {
        code: 11000,
        keyPattern: {
          user_id: 1,
        },
        keyValue: {
          user_id: USER_ID,
        },
      }),
    );

    await expectDomainError(
      grantLifetimeSubscription({
        userId: USER_ID,
        planId: PLAN_ID,
        staffId: STAFF_ID,
        reason: "Administrative grant.",
        now: NOW,
      }),
      409,
      "LIFETIME_SUBSCRIPTION_ALREADY_EXISTS",
    );



    expect(session.endSession).toHaveBeenCalledOnce();
  });

  it("ends the transaction session when the operation fails", async () => {
    mockGrantQueries();

    subscriptionCreate.mockRejectedValue(new Error("Database failure."));

    await expect(
      grantLifetimeSubscription({
        userId: USER_ID,
        planId: PLAN_ID,
        staffId: STAFF_ID,
        reason: "Administrative grant.",
        now: NOW,
      }),
    ).rejects.toThrow("Database failure.");



    expect(session.endSession).toHaveBeenCalledOnce();
  });

  it("does not create a subscription when entitlement snapshot creation fails", async () => {
    mockGrantQueries();

    entitlementSnapshot.mockRejectedValue(new Error("Snapshot failure."));

    await expect(
      grantLifetimeSubscription({
        userId: USER_ID,
        planId: PLAN_ID,
        staffId: STAFF_ID,
        reason: "Administrative grant.",
        now: NOW,
      }),
    ).rejects.toThrow("Snapshot failure.");

    expect(subscriptionCreate).not.toHaveBeenCalled();
  });
});

// ==================================================
// Subscription Cancellation
// ==================================================

describe("cancelSubscription", () => {
  it("cancels an active subscription", async () => {
    subscriptionFindById.mockReturnValue(
      createFindByIdQuery({
        _id: SUBSCRIPTION_ID,
        status: SUBSCRIPTION_STATUSES.ACTIVE,
      }),
    );

    const cancelledSubscription = {
      ...CREATED_SUBSCRIPTION,
      status: SUBSCRIPTION_STATUSES.CANCELLED,
    };

    subscriptionFindOneAndUpdate.mockResolvedValue(cancelledSubscription);

    const result = await cancelSubscription({
      subscriptionId: SUBSCRIPTION_ID,
      staffId: STAFF_ID,
      reason: "Administrative cancellation.",
      now: NOW,
    });

    expect(result).toBe(cancelledSubscription);

    expect(permissionCheck).toHaveBeenCalledWith(
      STAFF_ID,
      "subscription.cancel",
    );

    expect(subscriptionFindOneAndUpdate).toHaveBeenCalledWith(
      {
        _id: SUBSCRIPTION_ID,
        status: {
          $in: [SUBSCRIPTION_STATUSES.ACTIVE, SUBSCRIPTION_STATUSES.SCHEDULED],
        },
      },
      {
        $set: {
          status: SUBSCRIPTION_STATUSES.CANCELLED,
          cancellation: {
            cancelled_by_staff_id: STAFF_ID,
            cancelled_at: NOW,
            reason: "Administrative cancellation.",
          },
        },
      },
      {
        new: true,
        runValidators: true,
      },
    );
  });

  it("allows cancellation of a scheduled subscription", async () => {
    subscriptionFindById.mockReturnValue(
      createFindByIdQuery({
        _id: SUBSCRIPTION_ID,
        status: SUBSCRIPTION_STATUSES.SCHEDULED,
      }),
    );

    await cancelSubscription({
      subscriptionId: SUBSCRIPTION_ID,
      staffId: STAFF_ID,
      reason: "Customer request.",
      now: NOW,
    });

    expect(subscriptionFindOneAndUpdate).toHaveBeenCalledOnce();
  });

  it("rejects an invalid subscription ID", async () => {
    await expectDomainError(
      cancelSubscription({
        subscriptionId: "invalid",
        staffId: STAFF_ID,
        reason: "Cancellation.",
        now: NOW,
      }),
      400,
      "INVALID_REFERENCE",
    );

    expect(permissionCheck).not.toHaveBeenCalled();
  });

  it("rejects cancellation without permission", async () => {
    mockStaffPermission(false);

    await expectDomainError(
      cancelSubscription({
        subscriptionId: SUBSCRIPTION_ID,
        staffId: STAFF_ID,
        reason: "Cancellation.",
        now: NOW,
      }),
      403,
      "INSUFFICIENT_STAFF_PERMISSION",
    );

    expect(subscriptionFindById).not.toHaveBeenCalled();
  });

  it("rejects a missing subscription", async () => {
    subscriptionFindById.mockReturnValue(createFindByIdQuery(null));

    await expect(
      cancelSubscription({
        subscriptionId: SUBSCRIPTION_ID,
        staffId: STAFF_ID,
        reason: "Cancellation.",
        now: NOW,
      }),
    ).rejects.toMatchObject({
      statusCode: 404,
    });

    expect(subscriptionFindOneAndUpdate).not.toHaveBeenCalled();
  });

  it.each([
    SUBSCRIPTION_STATUSES.EXPIRED,
    SUBSCRIPTION_STATUSES.CANCELLED,
    SUBSCRIPTION_STATUSES.REFUNDED,
  ])("rejects cancellation of a %s subscription", async (status) => {
    subscriptionFindById.mockReturnValue(
      createFindByIdQuery({
        _id: SUBSCRIPTION_ID,
        status,
      }),
    );

    await expectDomainError(
      cancelSubscription({
        subscriptionId: SUBSCRIPTION_ID,
        staffId: STAFF_ID,
        reason: "Cancellation.",
        now: NOW,
      }),
      409,
      "SUBSCRIPTION_NOT_CANCELLABLE",
    );

    expect(subscriptionFindOneAndUpdate).not.toHaveBeenCalled();
  });

  it("rejects cancellation if the status changes before the atomic update", async () => {
    subscriptionFindById.mockReturnValue(
      createFindByIdQuery({
        _id: SUBSCRIPTION_ID,
        status: SUBSCRIPTION_STATUSES.ACTIVE,
      }),
    );

    subscriptionFindOneAndUpdate.mockResolvedValue(null);

    await expectDomainError(
      cancelSubscription({
        subscriptionId: SUBSCRIPTION_ID,
        staffId: STAFF_ID,
        reason: "Cancellation.",
        now: NOW,
      }),
      409,
      "SUBSCRIPTION_NOT_CANCELLABLE",
    );
  });
});

// ==================================================
// Self-Service Queries
// ==================================================

describe("Self-Service Queries", () => {
  const queryCases = [
    {
      name: "getMySubscriptions",
      fn: getMySubscriptions,
      filter: {
        user_id: USER_ID,
      },
      sort: {
        createdAt: -1,
      },
    },
    {
      name: "getMyActiveSubscriptions",
      fn: getMyActiveSubscriptions,
      filter: {
        user_id: USER_ID,
        status: SUBSCRIPTION_STATUSES.ACTIVE,
      },
      sort: {
        createdAt: -1,
      },
    },
    {
      name: "getMyScheduledSubscriptions",
      fn: getMyScheduledSubscriptions,
      filter: {
        user_id: USER_ID,
        status: SUBSCRIPTION_STATUSES.SCHEDULED,
      },
      sort: {
        starts_at: 1,
      },
    },
    {
      name: "getMySubscriptionHistory",
      fn: getMySubscriptionHistory,
      filter: {
        user_id: USER_ID,
        status: {
          $in: [
            SUBSCRIPTION_STATUSES.EXPIRED,
            SUBSCRIPTION_STATUSES.CANCELLED,
            SUBSCRIPTION_STATUSES.REFUNDED,
          ],
        },
      },
      sort: {
        createdAt: -1,
      },
    },
  ];

  it.each(queryCases)(
    "$name uses the correct user filter and sorting",
    async ({ fn, filter, sort }) => {
      const records = [CREATED_SUBSCRIPTION];

      subscriptionFind.mockReturnValue(createSortQuery(records));

      const result = await fn(USER_ID);

      expect(result).toBe(records);
      expect(subscriptionFind).toHaveBeenCalledWith(filter);

      expect(subscriptionFind.mock.results[0].value.sort).toHaveBeenCalledWith(
        sort,
      );

      expect(permissionCheck).not.toHaveBeenCalled();
    },
  );

  it.each(queryCases)("$name rejects an invalid user ID", async ({ fn }) => {
    await expectDomainError(fn("invalid"), 400, "INVALID_REFERENCE");

    expect(subscriptionFind).not.toHaveBeenCalled();
  });
});

// ==================================================
// Administrative Queries
// ==================================================

describe("Administrative Queries", () => {
  it("gets a subscription by ID after checking permission", async () => {
    subscriptionFindById.mockResolvedValue(CREATED_SUBSCRIPTION);

    const result = await getSubscriptionById(SUBSCRIPTION_ID, STAFF_ID);

    expect(result).toBe(CREATED_SUBSCRIPTION);

    expect(permissionCheck).toHaveBeenCalledWith(STAFF_ID, "subscription.view");

    expect(subscriptionFindById).toHaveBeenCalledWith(SUBSCRIPTION_ID);
  });

  it("rejects a missing subscription in the administrative query", async () => {
    subscriptionFindById.mockResolvedValue(null);

    await expect(
      getSubscriptionById(SUBSCRIPTION_ID, STAFF_ID),
    ).rejects.toMatchObject({
      statusCode: 404,
    });
  });

  it("rejects administrative access without permission", async () => {
    mockStaffPermission(false);

    await expectDomainError(
      getSubscriptionById(SUBSCRIPTION_ID, STAFF_ID),
      403,
      "INSUFFICIENT_STAFF_PERMISSION",
    );

    expect(subscriptionFindById).not.toHaveBeenCalled();
  });

  const administrativeQueryCases = [
    {
      name: "getUserSubscriptions",
      fn: getUserSubscriptions,
      args: [USER_ID, STAFF_ID],
      filter: {
        user_id: USER_ID,
      },
      sort: {
        createdAt: -1,
      },
    },
    {
      name: "getActiveSubscriptions",
      fn: getActiveSubscriptions,
      args: [STAFF_ID],
      filter: {
        status: SUBSCRIPTION_STATUSES.ACTIVE,
      },
      sort: {
        createdAt: -1,
      },
    },
    {
      name: "getScheduledSubscriptions",
      fn: getScheduledSubscriptions,
      args: [STAFF_ID],
      filter: {
        status: SUBSCRIPTION_STATUSES.SCHEDULED,
      },
      sort: {
        starts_at: 1,
      },
    },
    {
      name: "getSubscriptionHistory",
      fn: getSubscriptionHistory,
      args: [USER_ID, STAFF_ID],
      filter: {
        user_id: USER_ID,
        status: {
          $in: [
            SUBSCRIPTION_STATUSES.EXPIRED,
            SUBSCRIPTION_STATUSES.CANCELLED,
            SUBSCRIPTION_STATUSES.REFUNDED,
          ],
        },
      },
      sort: {
        createdAt: -1,
      },
    },
  ];

  it.each(administrativeQueryCases)(
    "$name checks permission and applies the correct filter",
    async ({ fn, args, filter, sort }) => {
      const records = [CREATED_SUBSCRIPTION];

      subscriptionFind.mockReturnValue(createSortQuery(records));

      const result = await fn(...args);

      expect(result).toBe(records);

      expect(permissionCheck).toHaveBeenCalledWith(
        STAFF_ID,
        "subscription.view",
      );

      expect(subscriptionFind).toHaveBeenCalledWith(filter);

      expect(subscriptionFind.mock.results[0].value.sort).toHaveBeenCalledWith(
        sort,
      );
    },
  );

  it.each(administrativeQueryCases)(
    "$name rejects access without permission",
    async ({ fn, args }) => {
      mockStaffPermission(false);

      await expectDomainError(
        fn(...args),
        403,
        "INSUFFICIENT_STAFF_PERMISSION",
      );

      expect(subscriptionFind).not.toHaveBeenCalled();
    },
  );
});

// ==================================================
// System Lifecycle Jobs
// ==================================================

describe("activateScheduledSubscriptions", () => {
  it("activates due scheduled subscriptions in batches", async () => {
    const candidates = [{ _id: SUBSCRIPTION_ID }];

    const firstQuery = createLifecycleQuery(candidates);
    const secondQuery = createLifecycleQuery([]);

    subscriptionFind
      .mockReturnValueOnce(firstQuery)
      .mockReturnValueOnce(secondQuery);

    subscriptionFindOneAndUpdate.mockResolvedValueOnce({
      ...CREATED_SUBSCRIPTION,
      status: SUBSCRIPTION_STATUSES.ACTIVE,
    });

    const result = await activateScheduledSubscriptions({
      batchSize: 10,
      now: NOW,
    });

    expect(result).toBe(1);

    expect(subscriptionFind).toHaveBeenCalledWith({
      status: SUBSCRIPTION_STATUSES.SCHEDULED,
      starts_at: {
        $lte: NOW,
      },
    });

    expect(firstQuery.select).toHaveBeenCalledWith("_id");

    expect(firstQuery.sort).toHaveBeenCalledWith({
      starts_at: 1,
      _id: 1,
    });

    expect(firstQuery.limit).toHaveBeenCalledWith(10);

    expect(subscriptionFindOneAndUpdate).toHaveBeenCalledWith(
      {
        _id: SUBSCRIPTION_ID,
        status: SUBSCRIPTION_STATUSES.SCHEDULED,
        starts_at: {
          $lte: NOW,
        },
      },
      {
        $set: {
          status: SUBSCRIPTION_STATUSES.ACTIVE,
          activated_at: NOW,
        },
      },
      {
        new: true,
        runValidators: true,
      },
    );
  });

  it("returns zero when no scheduled subscriptions are due", async () => {
    subscriptionFind.mockReturnValue(createLifecycleQuery([]));

    const result = await activateScheduledSubscriptions({
      now: NOW,
    });

    expect(result).toBe(0);
    expect(subscriptionFindOneAndUpdate).not.toHaveBeenCalled();
  });

  it("stops processing when all candidate updates lose a concurrency race", async () => {
    subscriptionFind.mockReturnValue(
      createLifecycleQuery([{ _id: SUBSCRIPTION_ID }]),
    );

    subscriptionFindOneAndUpdate.mockResolvedValue(null);

    const result = await activateScheduledSubscriptions({
      now: NOW,
    });

    expect(result).toBe(0);
    expect(subscriptionFind).toHaveBeenCalledOnce();
  });

  it("rejects an invalid batch size", async () => {
    await expectDomainError(
      activateScheduledSubscriptions({
        batchSize: 0,
        now: NOW,
      }),
      400,
      "INVALID_BATCH_SIZE",
    );

    expect(subscriptionFind).not.toHaveBeenCalled();
  });

  it("rejects a non-integer batch size", async () => {
    await expectDomainError(
      activateScheduledSubscriptions({
        batchSize: 1.5,
        now: NOW,
      }),
      400,
      "INVALID_BATCH_SIZE",
    );
  });

  it("rejects an invalid date", async () => {
    await expectDomainError(
      activateScheduledSubscriptions({
        now: "2026-12-26",
      }),
      400,
      "INVALID_DATE",
    );

    expect(subscriptionFind).not.toHaveBeenCalled();
  });
});

describe("expireActiveSubscriptions", () => {
  it("expires active subscriptions whose expiry date has passed", async () => {
    const candidates = [{ _id: SUBSCRIPTION_ID }];

    const firstQuery = createLifecycleQuery(candidates);
    const secondQuery = createLifecycleQuery([]);

    subscriptionFind
      .mockReturnValueOnce(firstQuery)
      .mockReturnValueOnce(secondQuery);

    subscriptionFindOneAndUpdate.mockResolvedValueOnce({
      ...CREATED_SUBSCRIPTION,
      status: SUBSCRIPTION_STATUSES.EXPIRED,
    });

    const result = await expireActiveSubscriptions({
      batchSize: 20,
      now: NOW,
    });

    expect(result).toBe(1);

    expect(subscriptionFind).toHaveBeenCalledWith({
      status: SUBSCRIPTION_STATUSES.ACTIVE,
      expires_at: {
        $lte: NOW,
      },
    });

    expect(firstQuery.sort).toHaveBeenCalledWith({
      expires_at: 1,
      _id: 1,
    });

    expect(firstQuery.limit).toHaveBeenCalledWith(20);

    expect(subscriptionFindOneAndUpdate).toHaveBeenCalledWith(
      {
        _id: SUBSCRIPTION_ID,
        status: SUBSCRIPTION_STATUSES.ACTIVE,
        expires_at: {
          $lte: NOW,
        },
      },
      {
        $set: {
          status: SUBSCRIPTION_STATUSES.EXPIRED,
        },
      },
      {
        new: true,
        runValidators: true,
      },
    );
  });

  it("returns zero when no active subscriptions have expired", async () => {
    subscriptionFind.mockReturnValue(createLifecycleQuery([]));

    const result = await expireActiveSubscriptions({
      now: NOW,
    });

    expect(result).toBe(0);
    expect(subscriptionFindOneAndUpdate).not.toHaveBeenCalled();
  });

  it("stops processing when no candidate can be atomically updated", async () => {
    subscriptionFind.mockReturnValue(
      createLifecycleQuery([{ _id: SUBSCRIPTION_ID }]),
    );

    subscriptionFindOneAndUpdate.mockResolvedValue(null);

    const result = await expireActiveSubscriptions({
      now: NOW,
    });

    expect(result).toBe(0);
    expect(subscriptionFind).toHaveBeenCalledOnce();
  });

  it("rejects an invalid batch size", async () => {
    await expectDomainError(
      expireActiveSubscriptions({
        batchSize: -1,
        now: NOW,
      }),
      400,
      "INVALID_BATCH_SIZE",
    );

    expect(subscriptionFind).not.toHaveBeenCalled();
  });

  it("rejects an invalid date", async () => {
    await expectDomainError(
      expireActiveSubscriptions({
        now: "invalid",
      }),
      400,
      "INVALID_DATE",
    );

    expect(subscriptionFind).not.toHaveBeenCalled();
  });
});
