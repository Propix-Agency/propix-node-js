import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  planSave: vi.fn(),
  planFindById: vi.fn(),
  planFindOne: vi.fn(),
  planFind: vi.fn(),

  categoryFindById: vi.fn(),
  pricingFindById: vi.fn(),
  entitlementFindById: vi.fn(),
}));

vi.mock("../../models/subscription/subscriptionPlan.model.js", () => {
  class SubscriptionPlan {
    constructor(data) {
      Object.assign(this, data);
    }

    save() {
      return mocks.planSave(this);
    }

    static findById(id) {
      return mocks.planFindById(id);
    }

    static findOne(query) {
      return mocks.planFindOne(query);
    }

    static find(query) {
      return mocks.planFind(query);
    }
  }

  return { default: SubscriptionPlan };
});

vi.mock("../../models/subscription/subscriptionCategory.model.js", () => ({
  default: {
    findById: (...args) => mocks.categoryFindById(...args),
  },
}));

vi.mock("../../models/subscription/entitlement.model.js", () => ({
  default: {
    findById: (...args) => mocks.entitlementFindById(...args),
  },
}));

vi.mock("../../models/financial/pricing.model.js", () => ({
  default: {
    findById: (...args) => mocks.pricingFindById(...args),
  },
}));

import {
  createSubscriptionPlan,
  updateSubscriptionPlan,
  setSubscriptionPlanActiveStatus,
  getSubscriptionPlanById,
  getSubscriptionPlansByCategory,
  listSubscriptionPlans,
} from "./subscriptionPlan.service.js";

const PLAN_ID = "65a000000000000000000001";
const CATEGORY_ID = "65a000000000000000000002";
const PRICING_ID = "65a000000000000000000003";
const ENTITLEMENT_ID = "65a000000000000000000004";

function createCategory(overrides = {}) {
  return {
    _id: CATEGORY_ID,
    is_active: true,
    ...overrides,
  };
}

function createPricing(overrides = {}) {
  return {
    _id: PRICING_ID,
    target: "subscription_plan",
    type: "fixed",
    isActive: true,
    ...overrides,
  };
}

function createEntitlement(overrides = {}) {
  return {
    _id: ENTITLEMENT_ID,
    key: "featured_listing",
    value_type: "number",
    is_active: true,
    ...overrides,
  };
}

function createPlanDocument(overrides = {}) {
  return {
    _id: PLAN_ID,
    category_id: CATEGORY_ID,
    pricing_id: PRICING_ID,
    name: { en: "Basic Plan" },
    slug: "basic-plan",
    description: { en: "Basic subscription" },
    entitlements: [],
    is_active: true,
    sort_order: 0,
    is_admin_only: false,
    set: vi.fn(function (updates) {
      Object.assign(this, updates);
    }),

    save: vi.fn(async function () {
      return this;
    }),

    ...overrides,
  };
}

function createSortedQuery(result) {
  return {
    sort: vi.fn().mockResolvedValue(result),
  };
}

function createSelectQuery(result) {
  return {
    select: vi.fn().mockResolvedValue(result),
  };
}

function validPlanData(overrides = {}) {
  return {
    category_id: CATEGORY_ID,
    pricing_id: PRICING_ID,
    name: { en: "Basic Plan" },
    slug: "basic-plan",
    description: { en: "Basic subscription" },
    entitlements: [],
    is_active: true,
    sort_order: 0,
    is_admin_only: false,
    ...overrides,
  };
}

describe("Subscription Plan Service", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.planSave.mockImplementation(async (document) => document);

    mocks.planFindById.mockResolvedValue(null);

    mocks.planFindOne.mockReturnValue(createSelectQuery(null));

    mocks.planFind.mockReturnValue(createSortedQuery([]));

    mocks.categoryFindById.mockResolvedValue(createCategory());

    mocks.pricingFindById.mockResolvedValue(createPricing());

    mocks.entitlementFindById.mockResolvedValue(createEntitlement());
  });

  describe("createSubscriptionPlan", () => {
    it("should create a subscription plan", async () => {
      const data = validPlanData();

      const result = await createSubscriptionPlan(data);

      expect(result).toBeDefined();
      expect(result.slug).toBe("basic-plan");

      expect(mocks.categoryFindById).toHaveBeenCalledWith(CATEGORY_ID);

      expect(mocks.pricingFindById).toHaveBeenCalledWith(PRICING_ID);

      expect(mocks.planSave).toHaveBeenCalledTimes(1);
    });

    it("should normalize the subscription plan slug", async () => {
      const result = await createSubscriptionPlan(
        validPlanData({
          slug: "  BASIC-PLAN  ",
        }),
      );

      expect(result.slug).toBe("basic-plan");
    });

    it("should reject non-object input", async () => {
      await expect(createSubscriptionPlan(null)).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_SUBSCRIPTION_PLAN_DATA",
      });

      expect(mocks.planSave).not.toHaveBeenCalled();
    });

    it("should reject unsupported fields", async () => {
      await expect(
        createSubscriptionPlan({
          ...validPlanData(),
          unexpectedField: true,
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_SUBSCRIPTION_PLAN_FIELDS",
      });

      expect(mocks.categoryFindById).not.toHaveBeenCalled();
      expect(mocks.planSave).not.toHaveBeenCalled();
    });

    it("should reject an invalid category ID", async () => {
      await expect(
        createSubscriptionPlan(
          validPlanData({
            category_id: "invalid-id",
          }),
        ),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_REFERENCE",
      });

      expect(mocks.categoryFindById).not.toHaveBeenCalled();
    });

    it("should reject when the category does not exist", async () => {
      mocks.categoryFindById.mockResolvedValue(null);

      await expect(
        createSubscriptionPlan(validPlanData()),
      ).rejects.toMatchObject({
        statusCode: 404,
      });

      expect(mocks.planSave).not.toHaveBeenCalled();
    });

    it("should reject an inactive category for an active plan", async () => {
      mocks.categoryFindById.mockResolvedValue(
        createCategory({ is_active: false }),
      );

      await expect(
        createSubscriptionPlan(validPlanData()),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INACTIVE_SUBSCRIPTION_CATEGORY",
      });

      expect(mocks.planSave).not.toHaveBeenCalled();
    });

    it("should reject pricing with an incorrect target", async () => {
      mocks.pricingFindById.mockResolvedValue(
        createPricing({ target: "service" }),
      );

      await expect(
        createSubscriptionPlan(validPlanData()),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_SUBSCRIPTION_PLAN_PRICING_TARGET",
      });

      expect(mocks.planSave).not.toHaveBeenCalled();
    });

    it("should reject percentage pricing", async () => {
      mocks.pricingFindById.mockResolvedValue(
        createPricing({ type: "percentage" }),
      );

      await expect(
        createSubscriptionPlan(validPlanData()),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_SUBSCRIPTION_PLAN_PRICING_TYPE",
      });

      expect(mocks.planSave).not.toHaveBeenCalled();
    });

    it("should reject inactive pricing for an active plan", async () => {
      mocks.pricingFindById.mockResolvedValue(
        createPricing({ isActive: false }),
      );

      await expect(
        createSubscriptionPlan(validPlanData()),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INACTIVE_SUBSCRIPTION_PLAN_PRICING",
      });
    });

    it("should reject duplicate subscription plan slugs", async () => {
      mocks.planFindOne.mockReturnValue(createSelectQuery({ _id: PLAN_ID }));

      await expect(
        createSubscriptionPlan(validPlanData()),
      ).rejects.toMatchObject({
        statusCode: 409,
        code: "DUPLICATE_SUBSCRIPTION_PLAN_SLUG",
      });

      expect(mocks.planSave).not.toHaveBeenCalled();
    });

    it("should convert duplicate key errors into a conflict error", async () => {
      mocks.planSave.mockRejectedValue({
        code: 11000,
        keyPattern: { slug: 1 },
      });

      await expect(
        createSubscriptionPlan(validPlanData()),
      ).rejects.toMatchObject({
        statusCode: 409,
        code: "DUPLICATE_SUBSCRIPTION_PLAN_SLUG",
      });
    });

    it("should reject non-array entitlements", async () => {
      await expect(
        createSubscriptionPlan(
          validPlanData({
            entitlements: {},
          }),
        ),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_SUBSCRIPTION_PLAN_ENTITLEMENTS",
      });
    });

    it("should reject non-object entitlement items", async () => {
      await expect(
        createSubscriptionPlan(
          validPlanData({
            entitlements: [null],
          }),
        ),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_SUBSCRIPTION_PLAN_ENTITLEMENT",
      });
    });

    it("should reject unsupported entitlement fields", async () => {
      await expect(
        createSubscriptionPlan(
          validPlanData({
            entitlements: [
              {
                entitlement_id: ENTITLEMENT_ID,
                value: 10,
                unexpectedField: true,
              },
            ],
          }),
        ),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_SUBSCRIPTION_PLAN_ENTITLEMENT_FIELDS",
      });

      expect(mocks.entitlementFindById).not.toHaveBeenCalled();
    });

    it("should reject duplicate entitlement references", async () => {
      await expect(
        createSubscriptionPlan(
          validPlanData({
            entitlements: [
              {
                entitlement_id: ENTITLEMENT_ID,
                value: 10,
              },
              {
                entitlement_id: ENTITLEMENT_ID,
                value: 20,
              },
            ],
          }),
        ),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "DUPLICATE_SUBSCRIPTION_PLAN_ENTITLEMENT",
      });

      expect(mocks.entitlementFindById).toHaveBeenCalledTimes(1);
    });

    it("should reject an inactive entitlement for an active plan", async () => {
      mocks.entitlementFindById.mockResolvedValue(
        createEntitlement({ is_active: false }),
      );

      await expect(
        createSubscriptionPlan(
          validPlanData({
            entitlements: [
              {
                entitlement_id: ENTITLEMENT_ID,
                value: 10,
              },
            ],
          }),
        ),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INACTIVE_SUBSCRIPTION_PLAN_ENTITLEMENT",
      });
    });

    it("should reject a number value for a boolean entitlement", async () => {
      mocks.entitlementFindById.mockResolvedValue(
        createEntitlement({
          value_type: "boolean",
        }),
      );

      await expect(
        createSubscriptionPlan(
          validPlanData({
            entitlements: [
              {
                entitlement_id: ENTITLEMENT_ID,
                value: 1,
              },
            ],
          }),
        ),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_ENTITLEMENT_VALUE",
      });
    });

    it("should reject a negative entitlement number", async () => {
      await expect(
        createSubscriptionPlan(
          validPlanData({
            entitlements: [
              {
                entitlement_id: ENTITLEMENT_ID,
                value: -1,
              },
            ],
          }),
        ),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_ENTITLEMENT_VALUE",
      });
    });

    it("should accept a valid entitlement", async () => {
      const result = await createSubscriptionPlan(
        validPlanData({
          entitlements: [
            {
              entitlement_id: ENTITLEMENT_ID,
              value: 10,
            },
          ],
        }),
      );

      expect(result.entitlements).toEqual([
        {
          entitlement_id: ENTITLEMENT_ID,
          value: 10,
        },
      ]);

      expect(mocks.planSave).toHaveBeenCalledTimes(1);
    });

    it("should allow inactive references when creating an inactive plan", async () => {
      mocks.categoryFindById.mockResolvedValue(
        createCategory({ is_active: false }),
      );

      mocks.pricingFindById.mockResolvedValue(
        createPricing({ isActive: false }),
      );

      mocks.entitlementFindById.mockResolvedValue(
        createEntitlement({ is_active: false }),
      );

      const result = await createSubscriptionPlan(
        validPlanData({
          is_active: false,
          entitlements: [
            {
              entitlement_id: ENTITLEMENT_ID,
              value: 10,
            },
          ],
        }),
      );

      expect(result).toBeDefined();
      expect(mocks.planSave).toHaveBeenCalledTimes(1);
    });

    it("should create an admin-only plan without pricing", async () => {
      const result = await createSubscriptionPlan(
        validPlanData({
          is_admin_only: true,
          pricing_id: null,
        }),
      );

      expect(result).toBeDefined();
      expect(result.is_admin_only).toBe(true);
      expect(result.pricing_id).toBeNull();

      expect(mocks.categoryFindById).toHaveBeenCalledWith(CATEGORY_ID);
      expect(mocks.pricingFindById).not.toHaveBeenCalled();
      expect(mocks.planSave).toHaveBeenCalledTimes(1);
    });

    it("should reject pricing on an admin-only plan", async () => {
      await expect(
        createSubscriptionPlan(
          validPlanData({
            is_admin_only: true,
            pricing_id: PRICING_ID,
          }),
        ),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "ADMIN_ONLY_PLAN_CANNOT_HAVE_PRICING",
      });

      expect(mocks.pricingFindById).not.toHaveBeenCalled();
      expect(mocks.planSave).not.toHaveBeenCalled();
    });

    it("should reject an invalid is_admin_only value", async () => {
      await expect(
        createSubscriptionPlan(
          validPlanData({
            is_admin_only: "maybe",
          }),
        ),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_SUBSCRIPTION_PLAN_TYPE",
      });

      expect(mocks.categoryFindById).not.toHaveBeenCalled();
      expect(mocks.planSave).not.toHaveBeenCalled();
    });

    it("should reject a commercial plan without pricing", async () => {
      await expect(
        createSubscriptionPlan(
          validPlanData({
            is_admin_only: false,
            pricing_id: null,
          }),
        ),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_REFERENCE",
      });

      expect(mocks.pricingFindById).not.toHaveBeenCalled();
      expect(mocks.planSave).not.toHaveBeenCalled();
    });
  });

  describe("updateSubscriptionPlan", () => {
    it("should update an existing subscription plan", async () => {
      const plan = createPlanDocument();

      mocks.planFindById.mockResolvedValue(plan);

      const result = await updateSubscriptionPlan(PLAN_ID, {
        name: { en: "Updated Plan" },
        sort_order: 5,
      });

      expect(plan.set).toHaveBeenCalledWith(
        expect.objectContaining({
          name: { en: "Updated Plan" },
          sort_order: 5,
          category_id: CATEGORY_ID,
          pricing_id: PRICING_ID,
        }),
      );

      expect(plan.save).toHaveBeenCalledTimes(1);
      expect(result).toBe(plan);
    });

    it("should reject an invalid plan ID", async () => {
      await expect(
        updateSubscriptionPlan("invalid-id", {
          name: { en: "Updated Plan" },
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_REFERENCE",
      });

      expect(mocks.planFindById).not.toHaveBeenCalled();
    });

    it("should reject non-object updates", async () => {
      await expect(updateSubscriptionPlan(PLAN_ID, null)).rejects.toMatchObject(
        {
          statusCode: 400,
          code: "INVALID_SUBSCRIPTION_PLAN_UPDATES",
        },
      );

      expect(mocks.planFindById).not.toHaveBeenCalled();
    });

    it("should reject attempts to update the immutable category ID", async () => {
      await expect(
        updateSubscriptionPlan(PLAN_ID, {
          category_id: CATEGORY_ID,
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_SUBSCRIPTION_PLAN_FIELDS",
      });

      expect(mocks.planFindById).not.toHaveBeenCalled();
    });

    it("should reject when the plan does not exist", async () => {
      mocks.planFindById.mockResolvedValue(null);

      await expect(
        updateSubscriptionPlan(PLAN_ID, {
          name: { en: "Updated Plan" },
        }),
      ).rejects.toMatchObject({
        statusCode: 404,
      });
    });

    it("should validate the merged plan data", async () => {
      const plan = createPlanDocument({
        slug: "old-plan",
      });

      mocks.planFindById.mockResolvedValue(plan);

      await updateSubscriptionPlan(PLAN_ID, {
        slug: "new-plan",
      });

      expect(mocks.planFindOne).toHaveBeenCalledWith({
        slug: "new-plan",
        _id: { $ne: PLAN_ID },
      });

      expect(plan.save).toHaveBeenCalledTimes(1);
    });

    it("should reject duplicate slugs during update", async () => {
      const plan = createPlanDocument();

      mocks.planFindById.mockResolvedValue(plan);

      mocks.planFindOne.mockReturnValue(
        createSelectQuery({
          _id: "65a000000000000000000009",
        }),
      );

      await expect(
        updateSubscriptionPlan(PLAN_ID, {
          slug: "another-plan",
        }),
      ).rejects.toMatchObject({
        statusCode: 409,
        code: "DUPLICATE_SUBSCRIPTION_PLAN_SLUG",
      });

      expect(plan.save).not.toHaveBeenCalled();
    });

    it("should allow updating an inactive plan with inactive references", async () => {
      const plan = createPlanDocument({
        is_active: false,
      });

      mocks.planFindById.mockResolvedValue(plan);

      mocks.categoryFindById.mockResolvedValue(
        createCategory({ is_active: false }),
      );

      mocks.pricingFindById.mockResolvedValue(
        createPricing({ isActive: false }),
      );

      const result = await updateSubscriptionPlan(PLAN_ID, {
        name: { en: "Updated Inactive Plan" },
      });

      expect(result).toBe(plan);
      expect(plan.save).toHaveBeenCalledTimes(1);
    });

    it("should reject attempts to change is_admin_only", async () => {
      await expect(
        updateSubscriptionPlan(PLAN_ID, {
          is_admin_only: true,
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_SUBSCRIPTION_PLAN_FIELDS",
      });

      expect(mocks.planFindById).not.toHaveBeenCalled();
      expect(mocks.planSave).not.toHaveBeenCalled();
    });

    it("should update an admin-only plan without pricing", async () => {
      const plan = createPlanDocument({
        is_admin_only: true,
        pricing_id: null,
      });

      mocks.planFindById.mockResolvedValue(plan);

      const result = await updateSubscriptionPlan(PLAN_ID, {
        name: { en: "Updated Admin Plan" },
      });

      expect(result).toBe(plan);

      expect(plan.set).toHaveBeenCalledWith(
        expect.objectContaining({
          category_id: CATEGORY_ID,
          pricing_id: null,
          name: { en: "Updated Admin Plan" },
        }),
      );

      expect(mocks.pricingFindById).not.toHaveBeenCalled();
      expect(plan.save).toHaveBeenCalledTimes(1);
    });

    it("should reject attempts to change is_admin_only", async () => {
      await expect(
        updateSubscriptionPlan(PLAN_ID, {
          is_admin_only: true,
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_SUBSCRIPTION_PLAN_FIELDS",
      });

      expect(mocks.planFindById).not.toHaveBeenCalled();
      expect(mocks.planSave).not.toHaveBeenCalled();
    });

    it("should update an admin-only plan without pricing", async () => {
      const plan = createPlanDocument({
        is_admin_only: true,
        pricing_id: null,
      });

      mocks.planFindById.mockResolvedValue(plan);

      const result = await updateSubscriptionPlan(PLAN_ID, {
        name: { en: "Updated Admin Plan" },
      });

      expect(result).toBe(plan);

      expect(plan.set).toHaveBeenCalledWith(
        expect.objectContaining({
          category_id: CATEGORY_ID,
          pricing_id: null,
          name: { en: "Updated Admin Plan" },
        }),
      );

      expect(mocks.pricingFindById).not.toHaveBeenCalled();
      expect(plan.save).toHaveBeenCalledTimes(1);
    });
  });

  describe("setSubscriptionPlanActiveStatus", () => {
    it("should activate an inactive plan", async () => {
      const plan = createPlanDocument({
        is_active: false,
      });

      mocks.planFindById.mockResolvedValue(plan);

      const result = await setSubscriptionPlanActiveStatus(PLAN_ID, true);

      expect(plan.is_active).toBe(true);
      expect(plan.save).toHaveBeenCalledTimes(1);
      expect(result).toBe(plan);
    });

    it("should deactivate an active plan", async () => {
      const plan = createPlanDocument({
        is_active: true,
      });

      mocks.planFindById.mockResolvedValue(plan);

      const result = await setSubscriptionPlanActiveStatus(PLAN_ID, false);

      expect(plan.is_active).toBe(false);
      expect(plan.save).toHaveBeenCalledTimes(1);
      expect(result).toBe(plan);
    });

    it("should reject a non-boolean status", async () => {
      await expect(
        setSubscriptionPlanActiveStatus(PLAN_ID, "true"),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_SUBSCRIPTION_PLAN_STATUS",
      });

      expect(mocks.planFindById).not.toHaveBeenCalled();
    });

    it("should reject when the plan does not exist", async () => {
      mocks.planFindById.mockResolvedValue(null);

      await expect(
        setSubscriptionPlanActiveStatus(PLAN_ID, true),
      ).rejects.toMatchObject({
        statusCode: 404,
      });
    });

    it("should reject activation when the category is inactive", async () => {
      const plan = createPlanDocument({
        is_active: false,
      });

      mocks.planFindById.mockResolvedValue(plan);

      mocks.categoryFindById.mockResolvedValue(
        createCategory({ is_active: false }),
      );

      await expect(
        setSubscriptionPlanActiveStatus(PLAN_ID, true),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INACTIVE_SUBSCRIPTION_CATEGORY",
      });

      expect(plan.save).not.toHaveBeenCalled();
    });

    it("should reject activation when pricing is inactive", async () => {
      const plan = createPlanDocument({
        is_active: false,
      });

      mocks.planFindById.mockResolvedValue(plan);

      mocks.pricingFindById.mockResolvedValue(
        createPricing({ isActive: false }),
      );

      await expect(
        setSubscriptionPlanActiveStatus(PLAN_ID, true),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INACTIVE_SUBSCRIPTION_PLAN_PRICING",
      });

      expect(plan.save).not.toHaveBeenCalled();
    });

    it("should not save when the requested status is unchanged", async () => {
      const plan = createPlanDocument({
        is_active: true,
      });

      mocks.planFindById.mockResolvedValue(plan);

      const result = await setSubscriptionPlanActiveStatus(PLAN_ID, true);

      expect(result).toBe(plan);
      expect(plan.save).not.toHaveBeenCalled();

      expect(mocks.categoryFindById).not.toHaveBeenCalled();
      expect(mocks.pricingFindById).not.toHaveBeenCalled();
    });

    it("should activate an admin-only plan without pricing", async () => {
      const plan = createPlanDocument({
        is_admin_only: true,
        pricing_id: null,
        is_active: false,
      });

      mocks.planFindById.mockResolvedValue(plan);

      const result = await setSubscriptionPlanActiveStatus(PLAN_ID, true);

      expect(result).toBe(plan);
      expect(plan.is_active).toBe(true);

      expect(mocks.categoryFindById).toHaveBeenCalledWith(CATEGORY_ID);
      expect(mocks.pricingFindById).not.toHaveBeenCalled();

      expect(plan.save).toHaveBeenCalledTimes(1);
    });
  });

  describe("getSubscriptionPlanById", () => {
    it("should return a subscription plan by ID", async () => {
      const plan = createPlanDocument();

      mocks.planFindById.mockResolvedValue(plan);

      const result = await getSubscriptionPlanById(PLAN_ID);

      expect(result).toBe(plan);

      expect(mocks.planFindById).toHaveBeenCalledWith(PLAN_ID);
    });

    it("should reject an invalid ID", async () => {
      await expect(getSubscriptionPlanById("invalid-id")).rejects.toMatchObject(
        {
          statusCode: 400,
          code: "INVALID_REFERENCE",
        },
      );

      expect(mocks.planFindById).not.toHaveBeenCalled();
    });

    it("should reject when the plan does not exist", async () => {
      mocks.planFindById.mockResolvedValue(null);

      await expect(getSubscriptionPlanById(PLAN_ID)).rejects.toMatchObject({
        statusCode: 404,
      });
    });
  });

  describe("getSubscriptionPlansByCategory", () => {
    it("should return plans belonging to a category", async () => {
      const plans = [
        createPlanDocument(),
        createPlanDocument({
          _id: "65a000000000000000000010",
          slug: "premium-plan",
        }),
      ];

      const query = createSortedQuery(plans);

      mocks.planFind.mockReturnValue(query);

      const result = await getSubscriptionPlansByCategory(CATEGORY_ID);

      expect(result).toEqual(plans);

      expect(mocks.planFind).toHaveBeenCalledWith({
        category_id: CATEGORY_ID,
      });

      expect(query.sort).toHaveBeenCalledWith({
        sort_order: 1,
        createdAt: -1,
      });
    });

    it("should allow listing plans under an inactive category", async () => {
      mocks.categoryFindById.mockResolvedValue(
        createCategory({ is_active: false }),
      );

      await getSubscriptionPlansByCategory(CATEGORY_ID);

      expect(mocks.planFind).toHaveBeenCalledWith({
        category_id: CATEGORY_ID,
      });
    });

    it("should reject an invalid category ID", async () => {
      await expect(
        getSubscriptionPlansByCategory("invalid-id"),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_REFERENCE",
      });

      expect(mocks.categoryFindById).not.toHaveBeenCalled();
      expect(mocks.planFind).not.toHaveBeenCalled();
    });

    it("should reject when the category does not exist", async () => {
      mocks.categoryFindById.mockResolvedValue(null);

      await expect(
        getSubscriptionPlansByCategory(CATEGORY_ID),
      ).rejects.toMatchObject({
        statusCode: 404,
      });

      expect(mocks.planFind).not.toHaveBeenCalled();
    });
  });

  describe("listSubscriptionPlans", () => {
    it("should return subscription plans", async () => {
      const plans = [createPlanDocument()];

      const query = createSortedQuery(plans);

      mocks.planFind.mockReturnValue(query);

      const result = await listSubscriptionPlans();

      expect(result).toEqual(plans);

      expect(mocks.planFind).toHaveBeenCalledWith({});

      expect(query.sort).toHaveBeenCalledWith({
        sort_order: 1,
        createdAt: -1,
      });
    });

    it("should apply supported filters", async () => {
      const query = createSortedQuery([]);

      mocks.planFind.mockReturnValue(query);

      await listSubscriptionPlans({
        category_id: CATEGORY_ID,
        is_active: true,
      });

      expect(mocks.planFind).toHaveBeenCalledWith({
        category_id: CATEGORY_ID,
        is_active: true,
      });
    });

    it("should reject unsupported filters", async () => {
      await expect(
        listSubscriptionPlans({
          unexpectedFilter: true,
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_SUBSCRIPTION_PLAN_FIELDS",
      });

      expect(mocks.planFind).not.toHaveBeenCalled();
    });

    it("should reject an invalid category filter", async () => {
      await expect(
        listSubscriptionPlans({
          category_id: "invalid-id",
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_REFERENCE",
      });

      expect(mocks.planFind).not.toHaveBeenCalled();
    });

    it("should reject a non-boolean active filter", async () => {
      await expect(
        listSubscriptionPlans({
          is_active: "true",
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_SUBSCRIPTION_PLAN_FILTER",
      });

      expect(mocks.planFind).not.toHaveBeenCalled();
    });

    it("should reject non-object filters", async () => {
      await expect(listSubscriptionPlans(null)).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_SUBSCRIPTION_PLAN_FILTERS",
      });

      expect(mocks.planFind).not.toHaveBeenCalled();
    });
  });
});
