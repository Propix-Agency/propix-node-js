import mongoose from "mongoose";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { Types } = mongoose;

import { INVOICE_STATUSES } from "../../models/financial/financial.constants.js";
import { SUPPORTED_LANGUAGES } from "../../models/shared/localization/localization.constants.js";

const mocks = vi.hoisted(() => ({
  invoiceSave: vi.fn(),
  invoiceFindById: vi.fn(),
  invoiceFindByIdSession: vi.fn(),
  invoiceFindOne: vi.fn(),
  invoiceFind: vi.fn(),
  entitlementFind: vi.fn(),
  entitlementFindSession: vi.fn(),
  couponFindOne: vi.fn(),
  couponFindOneSession: vi.fn(),
  getActivePricingForTarget: vi.fn(),
  subscriptionPlanFindById: vi.fn(),
  subscriptionPlanFindByIdSession: vi.fn(),
  pricingFindById: vi.fn(),
  pricingFindByIdSession: vi.fn(),
  userSettingFindOne: vi.fn(),
  userSettingFindOneSession: vi.fn(),
  getPropertyById: vi.fn(),
  reserveCouponForInvoice: vi.fn(),
  releaseCouponReservation: vi.fn(),
}));

vi.mock("../../models/financial/invoice.model.js", () => {
  class Invoice {
    constructor(data) {
      Object.assign(this, data);
    }

    save(options) {
      return mocks.invoiceSave(this, options);
    }

    static findById(id) {
      const result = mocks.invoiceFindById(id);

      const query = {
        session: (session) => {
          mocks.invoiceFindByIdSession(session);
          return query;
        },

        then: (resolve, reject) =>
          Promise.resolve(result).then(resolve, reject),
      };

      return query;
    }

    static findOne(query) {
      return mocks.invoiceFindOne(query);
    }

    static find(query) {
      return mocks.invoiceFind(query);
    }
  }

  return { default: Invoice };
});

vi.mock("../../models/subscription/subscriptionPlan.model.js", () => ({
  default: {
    findById: (...args) => {
      const result = mocks.subscriptionPlanFindById(...args);

      const query = {
        session: (session) => {
          mocks.subscriptionPlanFindByIdSession(session);
          return query;
        },

        then: (resolve, reject) =>
          Promise.resolve(result).then(resolve, reject),
      };

      return query;
    },
  },
}));

vi.mock("../../models/personas/users/user/user.setting.js", () => ({
  default: {
    findOne: (...args) => {
      const result = mocks.userSettingFindOne(...args);

      const query = {
        session: (session) => {
          mocks.userSettingFindOneSession(session);
          return query;
        },

        then: (resolve, reject) =>
          Promise.resolve(result).then(resolve, reject),
      };

      return query;
    },
  },
}));

vi.mock("../../models/financial/pricing.model.js", () => ({
  default: {
    findById: (...args) => {
      const result = mocks.pricingFindById(...args);

      const query = {
        session: (session) => {
          mocks.pricingFindByIdSession(session);
          return query;
        },

        then: (resolve, reject) =>
          Promise.resolve(result).then(resolve, reject),
      };

      return query;
    },
  },
}));

vi.mock("../../models/financial/coupon.model.js", () => ({
  default: {
    findOne: (...args) => {
      const result = mocks.couponFindOne(...args);

      const query = {
        session: (session) => {
          mocks.couponFindOneSession(session);
          return query;
        },

        then: (resolve, reject) =>
          Promise.resolve(result).then(resolve, reject),
      };

      return query;
    },
  },
}));

vi.mock("./pricing.service.js", () => ({
  getActivePricingForTarget: (...args) =>
    mocks.getActivePricingForTarget(...args),
}));

vi.mock("../property/property.service.js", () => ({
  getPropertyById: (...args) => mocks.getPropertyById(...args),
}));

vi.mock("./coupon.service.js", () => ({
  reserveCouponForInvoice: (...args) => mocks.reserveCouponForInvoice(...args),

  releaseCouponReservation: (...args) =>
    mocks.releaseCouponReservation(...args),
}));

vi.mock("./coupon.service.js", () => ({
  reserveCouponForInvoice: mocks.reserveCouponForInvoice,
  releaseCouponReservation: mocks.releaseCouponReservation,
}));

vi.mock("../../models/subscription/entitlement.model.js", () => ({
  default: {
    find: (...args) => {
      const result = mocks.entitlementFind(...args);

      const query = {
        session: (session) => {
          mocks.entitlementFindSession(session);
          return query;
        },

        then: (resolve, reject) =>
          Promise.resolve(result).then(resolve, reject),
      };

      return query;
    },
  },
}));

import {
  createInvoice,
  expireInvoice,
  getInvoiceById,
  getInvoiceByNumber,
  listInvoices,
  recordInvoicePayment,
  voidInvoice,
} from "./invoice.service.js";

const USER_ID = "65a000000000000000000001";
const INVOICE_ID = "65a000000000000000000002";
const PROPERTY_ID = "65a000000000000000000003";
const SUBSCRIPTION_PLAN_ID = "65a000000000000000000006";
const PRICING_ID = "65a000000000000000000004";
const COUPON_ID = "65a000000000000000000005";

const DATE = new Date("2026-06-01T00:00:00.000Z");

function createPricing(overrides = {}) {
  return {
    _id: PRICING_ID,
    type: "fixed",
    amount: 1000,
    rateBps: null,
    currency: "USD",
    minimumAmount: null,
    maximumAmount: null,
    ...overrides,
  };
}

function createLocalizedValue(value) {
  return new Map(
    SUPPORTED_LANGUAGES.map((language) => [language, `${value} (${language})`]),
  );
}

function createSubscriptionPlan(overrides = {}) {
  return {
    _id: SUBSCRIPTION_PLAN_ID,
    category_id: new Types.ObjectId(),
    pricing_id: PRICING_ID,
    is_active: true,
    is_admin_only: false,
    slug: "premium-plan",
    name: {
      en: "Premium Plan",
      ar: "الخطة المميزة",
    },
    description: {
      en: "Premium subscription plan",
      ar: "خطة اشتراك مميزة",
    },
    entitlements: [],
    ...overrides,
  };
}

function createSubscriptionPlanPricing(overrides = {}) {
  return {
    ...createPricing(),
    code: "premium_monthly",
    name: "Premium Monthly",
    target: "subscription_plan",
    type: "fixed",
    durationDays: 30,
    freeTrialDays: 0,
    isActive: true,
    effectiveFrom: new Date("2026-01-01T00:00:00.000Z"),
    effectiveUntil: null,
    ...overrides,
  };
}

function createEntitlement(overrides = {}) {
  return {
    _id: new Types.ObjectId(),
    key: "property_limit",
    name: createLocalizedValue("Property Limit"),
    description: createLocalizedValue("Maximum number of properties"),
    value_type: "number",
    aggregation_policy: "highest",
    unit: "property",
    is_active: true,
    ...overrides,
  };
}

function createCoupon(overrides = {}) {
  return {
    _id: COUPON_ID,
    code: "SAVE10",
    type: "percentage",
    discountRateBps: 1000,
    discountAmount: null,
    currency: "USD",
    maximumDiscount: null,
    minimumPurchase: 0,
    applicableTargets: [],
    usageLimit: null,
    usageCount: 0,
    perUserLimit: 1,
    reservedUsageCount: 0,
    validFrom: new Date("2026-01-01T00:00:00.000Z"),
    validUntil: null,
    isActive: true,
    ...overrides,
  };
}

function createProperty(overrides = {}) {
  return {
    _id: PROPERTY_ID,
    title: "Modern Apartment",
    purposes: [
      {
        type: "sale",
        pricing: {
          money: {
            amount: 5000000,
            currency: "USD",
          },
        },
      },
    ],
    ...overrides,
  };
}

function createInvoiceDocument(overrides = {}) {
  return {
    _id: new Types.ObjectId(),
    invoiceNumber: "INV-TEST-001",
    user: new Types.ObjectId(),
    currency: "USD",
    status: INVOICE_STATUSES.OPEN,
    amountPaid: {
      amount: 0,
      currency: "USD",
    },
    amountDue: {
      amount: 1000,
      currency: "USD",
    },
    voidedAt: null,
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

function validInvoiceData(overrides = {}) {
  return {
    userId: USER_ID,
    currency: "USD",
    items: [
      {
        target: "other",
        description: "Test service",
        quantity: 1,
      },
    ],
    ...overrides,
  };
}

function createActiveSession() {
  return {
    inTransaction: vi.fn(() => true),
  };
}

function createTransactionSession() {
  return {
    ...createActiveSession(),

    withTransaction: vi.fn(async (callback) => callback()),

    endSession: vi.fn(async () => {}),
  };
}

let transactionSession;

describe("Invoice Service", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    transactionSession = createTransactionSession();

    vi.spyOn(mongoose, "startSession").mockResolvedValue(transactionSession);

    mocks.invoiceSave.mockImplementation(async (document) => document);

    mocks.invoiceFindById.mockResolvedValue(null);
    mocks.invoiceFindOne.mockResolvedValue(null);
    mocks.invoiceFind.mockReturnValue(createSortedQuery([]));
    mocks.subscriptionPlanFindById.mockResolvedValue(null);
    mocks.pricingFindById.mockResolvedValue(null);
    mocks.entitlementFind.mockResolvedValue([]);
    mocks.entitlementFindSession.mockReset();
    mocks.subscriptionPlanFindByIdSession.mockReset();
    mocks.pricingFindByIdSession.mockReset();
    mocks.couponFindOne.mockResolvedValue(null);

    mocks.getActivePricingForTarget.mockImplementation(async () =>
      createPricing(),
    );
    mocks.userSettingFindOne.mockResolvedValue(null);
    mocks.userSettingFindOneSession.mockReset();
    mocks.getPropertyById.mockResolvedValue(createProperty());

    mocks.reserveCouponForInvoice.mockResolvedValue(null);
    mocks.releaseCouponReservation.mockResolvedValue(null);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("createInvoice", () => {
    it("should create an invoice with valid data", async () => {
      const result = await createInvoice(validInvoiceData());

      expect(result).toBeDefined();
      expect(result.user).toBe(USER_ID);
      expect(result.status).toBe("open");

      expect(result.subtotal).toEqual({
        amount: 1000,
        currency: "USD",
      });

      expect(result.total).toEqual({
        amount: 1000,
        currency: "USD",
      });

      expect(mocks.invoiceSave).toHaveBeenCalledTimes(1);
    });

    it("should create an invoice using the subscription plan pricing", async () => {
      const plan = createSubscriptionPlan();
      const pricing = createSubscriptionPlanPricing();

      mocks.subscriptionPlanFindById.mockResolvedValue(plan);
      mocks.pricingFindById.mockResolvedValue(pricing);

      const result = await createInvoice({
        ...validInvoiceData(),
        items: [
          {
            target: "subscription_plan",
            referenceId: SUBSCRIPTION_PLAN_ID,
            quantity: 1,
          },
        ],
      });

      expect(mocks.subscriptionPlanFindById).toHaveBeenCalledWith(
        SUBSCRIPTION_PLAN_ID,
      );

      expect(mocks.pricingFindById).toHaveBeenCalledWith(PRICING_ID);

      expect(mocks.getActivePricingForTarget).not.toHaveBeenCalled();

      expect(result.items[0]).toMatchObject({
        description: "الخطة المميزة",
        target: "subscription_plan",
        referenceId: SUBSCRIPTION_PLAN_ID,
        pricing: PRICING_ID,
        quantity: 1,
        unitPrice: {
          amount: 1000,
          currency: "USD",
        },
        total: {
          amount: 1000,
          currency: "USD",
        },
      });
      expect(mocks.userSettingFindOne).toHaveBeenCalledWith({
        user_id: USER_ID,
      });

      expect(mocks.userSettingFindOneSession).not.toHaveBeenCalled();
    });

    it("should create an invoice with a complete subscription snapshot", async () => {
      const entitlement = createEntitlement();

      const plan = createSubscriptionPlan({
        entitlements: [
          {
            entitlement_id: entitlement._id,
            value: 5,
          },
        ],
      });

      const pricing = createSubscriptionPlanPricing();

      mocks.subscriptionPlanFindById.mockResolvedValue(plan);
      mocks.pricingFindById.mockResolvedValue(pricing);
      mocks.entitlementFind.mockResolvedValue([entitlement]);

      const result = await createInvoice({
        ...validInvoiceData(),
        items: [
          {
            target: "subscription_plan",
            referenceId: SUBSCRIPTION_PLAN_ID,
            quantity: 1,
          },
        ],
      });

      expect(mocks.entitlementFind).toHaveBeenCalledWith({
        _id: {
          $in: [entitlement._id],
        },
      });

      expect(result.items[0].subscriptionSnapshot).toMatchObject({
        plan_snapshot: {
          plan_id: SUBSCRIPTION_PLAN_ID,
          category_id: plan.category_id,
          slug: plan.slug,
          is_admin_only: false,
          pricing_snapshot: {
            pricing_id: PRICING_ID,
            code: pricing.code,
            name: pricing.name,
            target: "subscription_plan",
            type: "fixed",
            amount: 1000,
            currency: "USD",
            interval: pricing.interval,
            duration_days: 30,
            free_trial_days: 0,
          },
        },
        entitlements_snapshot: [
          {
            entitlement_id: entitlement._id,
            key: entitlement.key,
            value_type: "number",
            aggregation_policy: "highest",
            unit: "property",
            value: 5,
          },
        ],
      });
    });

    it("should create an invoice with multiple subscription plans", async () => {
      const firstPlanId = new Types.ObjectId();
      const secondPlanId = new Types.ObjectId();

      const firstPricingId = new Types.ObjectId();
      const secondPricingId = new Types.ObjectId();

      const firstPlan = createSubscriptionPlan({
        _id: firstPlanId,
        pricing_id: firstPricingId,
        slug: "premium-plan",
      });

      const secondPlan = createSubscriptionPlan({
        _id: secondPlanId,
        pricing_id: secondPricingId,
        slug: "business-plan",
      });

      const firstPricing = createSubscriptionPlanPricing({
        _id: firstPricingId,
        code: "premium_monthly",
        amount: 1000,
      });

      const secondPricing = createSubscriptionPlanPricing({
        _id: secondPricingId,
        code: "business_monthly",
        amount: 2000,
      });

      const plans = new Map([
        [String(firstPlanId), firstPlan],
        [String(secondPlanId), secondPlan],
      ]);

      const pricings = new Map([
        [String(firstPricingId), firstPricing],
        [String(secondPricingId), secondPricing],
      ]);

      mocks.subscriptionPlanFindById.mockImplementation(
        async (id) => plans.get(String(id)) ?? null,
      );

      mocks.pricingFindById.mockImplementation(
        async (id) => pricings.get(String(id)) ?? null,
      );

      const result = await createInvoice({
        ...validInvoiceData(),
        items: [
          {
            target: "subscription_plan",
            referenceId: firstPlanId,
            quantity: 1,
          },
          {
            target: "subscription_plan",
            referenceId: secondPlanId,
            quantity: 1,
          },
        ],
      });

      expect(result.items).toHaveLength(2);

      expect(
        result.items.map(
          (item) => item.subscriptionSnapshot.plan_snapshot.plan_id,
        ),
      ).toEqual([firstPlanId, secondPlanId]);

      expect(
        result.items.map(
          (item) =>
            item.subscriptionSnapshot.plan_snapshot.pricing_snapshot.pricing_id,
        ),
      ).toEqual([firstPricingId, secondPricingId]);

      expect(result.subtotal).toEqual({
        amount: 3000,
        currency: "USD",
      });

      expect(result.total).toEqual({
        amount: 3000,
        currency: "USD",
      });

      expect(mocks.subscriptionPlanFindById).toHaveBeenCalledTimes(2);
      expect(mocks.pricingFindById).toHaveBeenCalledTimes(2);
    });

    it("should reject a subscription plan with a missing entitlement", async () => {
      const entitlement = createEntitlement();

      const plan = createSubscriptionPlan({
        entitlements: [
          {
            entitlement_id: entitlement._id,
            value: 5,
          },
        ],
      });

      const pricing = createSubscriptionPlanPricing();

      mocks.subscriptionPlanFindById.mockResolvedValue(plan);
      mocks.pricingFindById.mockResolvedValue(pricing);
      mocks.entitlementFind.mockResolvedValue([]);

      await expect(
        createInvoice({
          ...validInvoiceData(),
          items: [
            {
              target: "subscription_plan",
              referenceId: SUBSCRIPTION_PLAN_ID,
              quantity: 1,
            },
          ],
        }),
      ).rejects.toMatchObject({
        statusCode: 409,
        code: "SUBSCRIPTION_PLAN_ENTITLEMENT_NOT_FOUND",
      });

      expect(mocks.invoiceSave).not.toHaveBeenCalled();
    });

    it("should reject an inactive subscription plan entitlement", async () => {
      const entitlement = createEntitlement({
        is_active: false,
      });

      const plan = createSubscriptionPlan({
        entitlements: [
          {
            entitlement_id: entitlement._id,
            value: 5,
          },
        ],
      });

      const pricing = createSubscriptionPlanPricing();

      mocks.subscriptionPlanFindById.mockResolvedValue(plan);
      mocks.pricingFindById.mockResolvedValue(pricing);
      mocks.entitlementFind.mockResolvedValue([entitlement]);

      await expect(
        createInvoice({
          ...validInvoiceData(),
          items: [
            {
              target: "subscription_plan",
              referenceId: SUBSCRIPTION_PLAN_ID,
              quantity: 1,
            },
          ],
        }),
      ).rejects.toMatchObject({
        statusCode: 409,
        code: "SUBSCRIPTION_PLAN_ENTITLEMENT_INACTIVE",
      });

      expect(mocks.invoiceSave).not.toHaveBeenCalled();
    });

    it("should reject a subscription plan entitlement with an invalid value type", async () => {
      const entitlement = createEntitlement();

      const plan = createSubscriptionPlan({
        entitlements: [
          {
            entitlement_id: entitlement._id,
            value: "five",
          },
        ],
      });

      const pricing = createSubscriptionPlanPricing();

      mocks.subscriptionPlanFindById.mockResolvedValue(plan);
      mocks.pricingFindById.mockResolvedValue(pricing);
      mocks.entitlementFind.mockResolvedValue([entitlement]);

      await expect(
        createInvoice({
          ...validInvoiceData(),
          items: [
            {
              target: "subscription_plan",
              referenceId: SUBSCRIPTION_PLAN_ID,
              quantity: 1,
            },
          ],
        }),
      ).rejects.toMatchObject({
        statusCode: 409,
        code: "SUBSCRIPTION_PLAN_ENTITLEMENT_VALUE_INVALID",
      });

      expect(mocks.invoiceSave).not.toHaveBeenCalled();
    });

    it("should reject a subscription plan entitlement with an invalid aggregation policy", async () => {
      const entitlement = createEntitlement({
        value_type: "boolean",
        aggregation_policy: "highest",
        unit: null,
      });

      const plan = createSubscriptionPlan({
        entitlements: [
          {
            entitlement_id: entitlement._id,
            value: true,
          },
        ],
      });

      const pricing = createSubscriptionPlanPricing();

      mocks.subscriptionPlanFindById.mockResolvedValue(plan);
      mocks.pricingFindById.mockResolvedValue(pricing);
      mocks.entitlementFind.mockResolvedValue([entitlement]);

      await expect(
        createInvoice({
          ...validInvoiceData(),
          items: [
            {
              target: "subscription_plan",
              referenceId: SUBSCRIPTION_PLAN_ID,
              quantity: 1,
            },
          ],
        }),
      ).rejects.toMatchObject({
        statusCode: 409,
        code: "SUBSCRIPTION_PLAN_ENTITLEMENT_POLICY_INVALID",
      });

      expect(mocks.invoiceSave).not.toHaveBeenCalled();
    });

    it("should reject duplicate subscription plan entitlements", async () => {
      const entitlement = createEntitlement();

      const plan = createSubscriptionPlan({
        entitlements: [
          {
            entitlement_id: entitlement._id,
            value: 5,
          },
          {
            entitlement_id: entitlement._id,
            value: 10,
          },
        ],
      });

      const pricing = createSubscriptionPlanPricing();

      mocks.subscriptionPlanFindById.mockResolvedValue(plan);
      mocks.pricingFindById.mockResolvedValue(pricing);

      await expect(
        createInvoice({
          ...validInvoiceData(),
          items: [
            {
              target: "subscription_plan",
              referenceId: SUBSCRIPTION_PLAN_ID,
              quantity: 1,
            },
          ],
        }),
      ).rejects.toMatchObject({
        statusCode: 409,
        code: "SUBSCRIPTION_PLAN_DUPLICATE_ENTITLEMENTS",
      });

      expect(mocks.entitlementFind).not.toHaveBeenCalled();
      expect(mocks.invoiceSave).not.toHaveBeenCalled();
    });

    it("should reject an invalid subscription plan entitlement reference", async () => {
      const plan = createSubscriptionPlan({
        entitlements: [
          {
            entitlement_id: "invalid-object-id",
            value: 5,
          },
        ],
      });

      const pricing = createSubscriptionPlanPricing();

      mocks.subscriptionPlanFindById.mockResolvedValue(plan);
      mocks.pricingFindById.mockResolvedValue(pricing);

      await expect(
        createInvoice({
          ...validInvoiceData(),
          items: [
            {
              target: "subscription_plan",
              referenceId: SUBSCRIPTION_PLAN_ID,
              quantity: 1,
            },
          ],
        }),
      ).rejects.toMatchObject({
        statusCode: 409,
        code: "SUBSCRIPTION_PLAN_ENTITLEMENT_REFERENCE_INVALID",
      });

      expect(mocks.entitlementFind).not.toHaveBeenCalled();
      expect(mocks.invoiceSave).not.toHaveBeenCalled();
    });

    it("should skip entitlement lookup when a subscription plan has no entitlements", async () => {
      const plan = createSubscriptionPlan({
        entitlements: [],
      });

      const pricing = createSubscriptionPlanPricing();

      mocks.subscriptionPlanFindById.mockResolvedValue(plan);
      mocks.pricingFindById.mockResolvedValue(pricing);

      const result = await createInvoice({
        ...validInvoiceData(),
        items: [
          {
            target: "subscription_plan",
            referenceId: SUBSCRIPTION_PLAN_ID,
            quantity: 1,
          },
        ],
      });

      expect(mocks.entitlementFind).not.toHaveBeenCalled();

      expect(
        result.items[0].subscriptionSnapshot.entitlements_snapshot,
      ).toEqual([]);
    });

    it("should use the provided session when querying subscription plan entitlements", async () => {
      const session = createActiveSession();
      const entitlement = createEntitlement();

      const plan = createSubscriptionPlan({
        entitlements: [
          {
            entitlement_id: entitlement._id,
            value: 5,
          },
        ],
      });

      const pricing = createSubscriptionPlanPricing();

      mocks.subscriptionPlanFindById.mockResolvedValue(plan);
      mocks.pricingFindById.mockResolvedValue(pricing);
      mocks.entitlementFind.mockResolvedValue([entitlement]);

      await createInvoice({
        ...validInvoiceData(),
        session,
        items: [
          {
            target: "subscription_plan",
            referenceId: SUBSCRIPTION_PLAN_ID,
            quantity: 1,
          },
        ],
      });

      expect(mocks.entitlementFindSession).toHaveBeenCalledWith(session);
    });

    it("should use the user's preferred language for subscription plan description", async () => {
      const plan = createSubscriptionPlan();
      const pricing = createSubscriptionPlanPricing();

      mocks.subscriptionPlanFindById.mockResolvedValue(plan);
      mocks.pricingFindById.mockResolvedValue(pricing);

      mocks.userSettingFindOne.mockResolvedValue({
        language: "en",
      });

      const result = await createInvoice({
        ...validInvoiceData(),
        items: [
          {
            target: "subscription_plan",
            referenceId: SUBSCRIPTION_PLAN_ID,
            quantity: 1,
          },
        ],
      });

      expect(result.items[0].description).toBe("Premium Plan");
    });

    it("should read user settings using the supplied transaction session", async () => {
      const plan = createSubscriptionPlan();
      const pricing = createSubscriptionPlanPricing();
      const session = createActiveSession();

      mocks.subscriptionPlanFindById.mockResolvedValue(plan);
      mocks.pricingFindById.mockResolvedValue(pricing);

      mocks.userSettingFindOne.mockResolvedValue({
        language: "en",
      });

      await createInvoice({
        ...validInvoiceData(),
        session,
        items: [
          {
            target: "subscription_plan",
            referenceId: SUBSCRIPTION_PLAN_ID,
            quantity: 1,
          },
        ],
      });

      expect(mocks.userSettingFindOneSession).toHaveBeenCalledWith(session);
    });

    it("should not query user settings when invoice has no subscription plan", async () => {
      await createInvoice(validInvoiceData());

      expect(mocks.userSettingFindOne).not.toHaveBeenCalled();
    });

    it("should reject a subscription plan with a missing language translation", async () => {
      const plan = createSubscriptionPlan({
        name: {
          en: "Premium Plan",
        },
      });

      mocks.subscriptionPlanFindById.mockResolvedValue(plan);
      mocks.pricingFindById.mockResolvedValue(createSubscriptionPlanPricing());

      await expect(
        createInvoice({
          ...validInvoiceData(),
          items: [
            {
              target: "subscription_plan",
              referenceId: SUBSCRIPTION_PLAN_ID,
              quantity: 1,
            },
          ],
        }),
      ).rejects.toMatchObject({
        code: "SUBSCRIPTION_PLAN_NAME_TRANSLATION_MISSING",
      });
    });

    it("should reject a subscription plan item without reference ID", async () => {
      await expect(
        createInvoice({
          ...validInvoiceData(),
          items: [
            {
              target: "subscription_plan",
              description: "Premium subscription",
            },
          ],
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "SUBSCRIPTION_PLAN_REFERENCE_REQUIRED",
      });

      expect(mocks.subscriptionPlanFindById).not.toHaveBeenCalled();
      expect(mocks.invoiceSave).not.toHaveBeenCalled();
    });

    it("should reject a subscription plan that does not exist", async () => {
      mocks.subscriptionPlanFindById.mockResolvedValue(null);

      await expect(
        createInvoice({
          ...validInvoiceData(),
          items: [
            {
              target: "subscription_plan",
              referenceId: SUBSCRIPTION_PLAN_ID,
              description: "Premium subscription",
            },
          ],
        }),
      ).rejects.toMatchObject({
        statusCode: 404,
        code: "SUBSCRIPTION_PLAN_NOT_FOUND",
      });

      expect(mocks.invoiceSave).not.toHaveBeenCalled();
    });

    it("should reject an inactive subscription plan", async () => {
      mocks.subscriptionPlanFindById.mockResolvedValue(
        createSubscriptionPlan({ is_active: false }),
      );

      await expect(
        createInvoice({
          ...validInvoiceData(),
          items: [
            {
              target: "subscription_plan",
              referenceId: SUBSCRIPTION_PLAN_ID,
              description: "Premium subscription",
            },
          ],
        }),
      ).rejects.toMatchObject({
        statusCode: 409,
        code: "SUBSCRIPTION_PLAN_INACTIVE",
      });

      expect(mocks.pricingFindById).not.toHaveBeenCalled();
      expect(mocks.invoiceSave).not.toHaveBeenCalled();
    });

    it("should reject a subscription plan without an existing pricing rule", async () => {
      mocks.subscriptionPlanFindById.mockResolvedValue(
        createSubscriptionPlan(),
      );

      mocks.pricingFindById.mockResolvedValue(null);

      await expect(
        createInvoice({
          ...validInvoiceData(),
          items: [
            {
              target: "subscription_plan",
              referenceId: SUBSCRIPTION_PLAN_ID,
              description: "Premium subscription",
            },
          ],
        }),
      ).rejects.toMatchObject({
        statusCode: 404,
        code: "SUBSCRIPTION_PLAN_PRICING_NOT_FOUND",
      });

      expect(mocks.invoiceSave).not.toHaveBeenCalled();
    });

    it("should reject subscription pricing with an invalid target or type", async () => {
      mocks.subscriptionPlanFindById.mockResolvedValue(
        createSubscriptionPlan(),
      );

      mocks.pricingFindById.mockResolvedValue(
        createSubscriptionPlanPricing({
          target: "other",
        }),
      );

      await expect(
        createInvoice({
          ...validInvoiceData(),
          items: [
            {
              target: "subscription_plan",
              referenceId: SUBSCRIPTION_PLAN_ID,
              description: "Premium subscription",
            },
          ],
        }),
      ).rejects.toMatchObject({
        statusCode: 409,
        code: "SUBSCRIPTION_PLAN_PRICING_INVALID",
      });

      expect(mocks.invoiceSave).not.toHaveBeenCalled();
    });

    it("should reject subscription pricing with a different currency", async () => {
      mocks.subscriptionPlanFindById.mockResolvedValue(
        createSubscriptionPlan(),
      );

      mocks.pricingFindById.mockResolvedValue(
        createSubscriptionPlanPricing({
          currency: "LBP",
        }),
      );

      await expect(
        createInvoice({
          ...validInvoiceData(),
          currency: "USD",
          items: [
            {
              target: "subscription_plan",
              referenceId: SUBSCRIPTION_PLAN_ID,
              description: "Premium subscription",
            },
          ],
        }),
      ).rejects.toMatchObject({
        statusCode: 409,
        code: "PRICING_CURRENCY_MISMATCH",
      });

      expect(mocks.invoiceSave).not.toHaveBeenCalled();
    });

    it("should reject expired subscription pricing", async () => {
      mocks.subscriptionPlanFindById.mockResolvedValue(
        createSubscriptionPlan(),
      );

      mocks.pricingFindById.mockResolvedValue(
        createSubscriptionPlanPricing({
          effectiveUntil: new Date("2026-01-02T00:00:00.000Z"),
        }),
      );

      await expect(
        createInvoice({
          ...validInvoiceData(),
          items: [
            {
              target: "subscription_plan",
              referenceId: SUBSCRIPTION_PLAN_ID,
              description: "Premium subscription",
            },
          ],
        }),
      ).rejects.toMatchObject({
        statusCode: 409,
        code: "SUBSCRIPTION_PLAN_PRICING_NOT_EFFECTIVE",
      });

      expect(mocks.invoiceSave).not.toHaveBeenCalled();
    });

    it("should use the default invoice currency", async () => {
      const result = await createInvoice({
        userId: USER_ID,
        items: [
          {
            target: "other",
            description: "Test service",
          },
        ],
      });

      expect(result.currency).toBe("USD");
    });

    it("should reject non-object input", async () => {
      await expect(createInvoice(null)).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_INPUT",
      });

      expect(mocks.invoiceSave).not.toHaveBeenCalled();
    });

    it("should reject unsupported invoice fields", async () => {
      await expect(
        createInvoice({
          ...validInvoiceData(),
          unexpectedField: true,
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "UNSUPPORTED_FIELDS",
      });
    });

    it("should reject an invalid user ID", async () => {
      await expect(
        createInvoice({
          ...validInvoiceData(),
          userId: "invalid-id",
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_OBJECT_ID",
      });
    });

    it("should reject an unsupported currency", async () => {
      await expect(
        createInvoice({
          ...validInvoiceData(),
          currency: "EUR",
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_CURRENCY",
      });
    });

    it("should reject an empty invoice items array", async () => {
      await expect(
        createInvoice({
          ...validInvoiceData(),
          items: [],
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVOICE_ITEMS_REQUIRED",
      });
    });

    it("should reject an invalid invoice item", async () => {
      await expect(
        createInvoice({
          ...validInvoiceData(),
          items: [null],
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
      });
    });

    it("should reject unsupported invoice item fields", async () => {
      await expect(
        createInvoice({
          ...validInvoiceData(),
          items: [
            {
              target: "other",
              description: "Test service",
              baseAmount: 5000,
            },
          ],
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "UNSUPPORTED_FIELDS",
      });
    });

    it("should reject an invalid item target", async () => {
      await expect(
        createInvoice({
          ...validInvoiceData(),
          items: [
            {
              target: "invalid_target",
              description: "Test service",
            },
          ],
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_PRICING_TARGET",
      });
    });

    it("should reject a missing description for non-property items", async () => {
      await expect(
        createInvoice({
          ...validInvoiceData(),
          items: [{ target: "other" }],
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_ITEM_DESCRIPTION",
      });
    });

    it("should reject an invalid quantity", async () => {
      await expect(
        createInvoice({
          ...validInvoiceData(),
          items: [
            {
              target: "other",
              description: "Test service",
              quantity: 0,
            },
          ],
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_AMOUNT",
      });
    });

    it("should reject subscription plan items with quantity greater than one", async () => {
      await expect(
        createInvoice({
          ...validInvoiceData(),
          items: [
            {
              target: "subscription_plan",
              referenceId: new Types.ObjectId(),
              quantity: 2,
            },
          ],
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "SUBSCRIPTION_PLAN_QUANTITY_INVALID",
      });
    });

    it("should reject an invalid reference ID", async () => {
      await expect(
        createInvoice({
          ...validInvoiceData(),
          items: [
            {
              target: "other",
              description: "Test service",
              referenceId: "invalid-id",
            },
          ],
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_REFERENCE_ID",
      });
    });

    it("should reject an invalid due date", async () => {
      await expect(
        createInvoice({
          ...validInvoiceData(),
          dueDate: new Date("2020-01-01T00:00:00.000Z"),
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_DUE_DATE",
      });
    });

    it("should calculate item totals using quantity", async () => {
      const result = await createInvoice({
        ...validInvoiceData(),
        items: [
          {
            target: "other",
            description: "Test service",
            quantity: 3,
          },
        ],
      });

      expect(result.items[0].total).toEqual({
        amount: 3000,
        currency: "USD",
      });

      expect(result.subtotal.amount).toBe(3000);
    });

    it("should reject unsupported pricing types", async () => {
      mocks.getActivePricingForTarget.mockResolvedValue(
        createPricing({ type: "unsupported" }),
      );

      await expect(createInvoice(validInvoiceData())).rejects.toMatchObject({
        statusCode: 400,
        code: "UNSUPPORTED_PRICING_TYPE",
      });
    });

    it("should reject percentage pricing without a supported base source", async () => {
      mocks.getActivePricingForTarget.mockResolvedValue(
        createPricing({
          type: "percentage",
          rateBps: 1000,
        }),
      );

      await expect(createInvoice(validInvoiceData())).rejects.toMatchObject({
        statusCode: 400,
        code: "PRICING_BASE_SOURCE_NOT_SUPPORTED",
      });
    });

    it("should calculate percentage property listing pricing from trusted property data", async () => {
      mocks.getActivePricingForTarget.mockResolvedValue(
        createPricing({
          type: "percentage",
          amount: null,
          rateBps: 1000,
          minimumAmount: null,
          maximumAmount: null,
        }),
      );

      const result = await createInvoice({
        userId: USER_ID,
        currency: "USD",
        items: [
          {
            target: "property_listing",
            referenceId: PROPERTY_ID,
            purposeType: "sale",
          },
        ],
      });

      expect(mocks.getPropertyById).toHaveBeenCalledWith(PROPERTY_ID, {});

      expect(result.items[0].unitPrice.amount).toBe(500000);

      expect(result.items[0].description).toBe(
        "Modern Apartment - sale listing fee",
      );
    });

    it("should reject property listing without a valid purpose", async () => {
      await expect(
        createInvoice({
          userId: USER_ID,
          items: [
            {
              target: "property_listing",
              referenceId: PROPERTY_ID,
              purposeType: "invalid",
            },
          ],
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_PROPERTY_PURPOSE",
      });
    });

    it("should reject property listing without a reference ID", async () => {
      await expect(
        createInvoice({
          userId: USER_ID,
          items: [
            {
              target: "property_listing",
              purposeType: "sale",
            },
          ],
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_OBJECT_ID",
      });
    });

    it("should reject a property purpose that does not exist", async () => {
      mocks.getPropertyById.mockResolvedValue(createProperty({ purposes: [] }));

      await expect(
        createInvoice({
          userId: USER_ID,
          items: [
            {
              target: "property_listing",
              referenceId: PROPERTY_ID,
              purposeType: "sale",
            },
          ],
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "PROPERTY_PURPOSE_NOT_FOUND",
      });
    });

    it("should reject a property purpose without a price", async () => {
      mocks.getPropertyById.mockResolvedValue(
        createProperty({
          purposes: [{ type: "sale" }],
        }),
      );

      await expect(
        createInvoice({
          userId: USER_ID,
          items: [
            {
              target: "property_listing",
              referenceId: PROPERTY_ID,
              purposeType: "sale",
            },
          ],
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "PROPERTY_PRICE_NOT_FOUND",
      });
    });

    it("should reject a property currency mismatch", async () => {
      mocks.getPropertyById.mockResolvedValue(
        createProperty({
          purposes: [
            {
              type: "sale",
              pricing: {
                money: {
                  amount: 5000000,
                  currency: "LBP",
                },
              },
            },
          ],
        }),
      );

      await expect(
        createInvoice({
          userId: USER_ID,
          currency: "USD",
          items: [
            {
              target: "property_listing",
              referenceId: PROPERTY_ID,
              purposeType: "sale",
            },
          ],
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "PROPERTY_CURRENCY_MISMATCH",
      });
    });

    it("should apply pricing minimum and maximum amounts", async () => {
      mocks.getActivePricingForTarget.mockResolvedValue(
        createPricing({
          type: "percentage",
          amount: null,
          rateBps: 1000,
          minimumAmount: 600000,
          maximumAmount: 700000,
        }),
      );

      const result = await createInvoice({
        userId: USER_ID,
        items: [
          {
            target: "property_listing",
            referenceId: PROPERTY_ID,
            purposeType: "sale",
          },
        ],
      });

      expect(result.items[0].unitPrice.amount).toBe(600000);
    });

    it("should convert duplicate invoice number errors into a conflict error", async () => {
      mocks.invoiceSave.mockRejectedValueOnce({
        code: 11000,
        keyPattern: {
          invoiceNumber: 1,
        },
      });

      await expect(createInvoice(validInvoiceData())).rejects.toMatchObject({
        statusCode: 409,
        code: "INVOICE_NUMBER_CONFLICT",
      });
    });

    it("should create an invoice inside an active transaction", async () => {
      const session = {
        inTransaction: vi.fn(() => true),
      };

      const result = await createInvoice({
        ...validInvoiceData(),
        session,
      });

      expect(result).toBeDefined();
      expect(session.inTransaction).toHaveBeenCalledTimes(1);

      expect(mocks.getActivePricingForTarget).toHaveBeenCalledWith(
        "other",
        expect.objectContaining({
          currency: "USD",
          session,
        }),
      );

      expect(mocks.invoiceSave).toHaveBeenCalledTimes(1);
    });

    it("should save the invoice using the provided transaction session", async () => {
      const session = {
        inTransaction: vi.fn(() => true),
      };

      await createInvoice({
        ...validInvoiceData(),
        session,
      });

      expect(mocks.invoiceSave).toHaveBeenCalledWith(expect.any(Object), {
        session,
      });
    });

    it("should pass the transaction session to property lookup", async () => {
      const session = {
        inTransaction: vi.fn(() => true),
      };

      await createInvoice({
        userId: USER_ID,
        session,
        items: [
          {
            target: "property_listing",
            referenceId: PROPERTY_ID,
            purposeType: "sale",
          },
        ],
      });

      expect(mocks.getPropertyById).toHaveBeenCalledWith(PROPERTY_ID, {
        session,
      });
    });

    it("should query the coupon using the provided transaction session", async () => {
      const session = createActiveSession();

      mocks.couponFindOne.mockResolvedValue(createCoupon());

      await createInvoice({
        ...validInvoiceData(),
        couponCode: "SAVE10",
        session,
      });

      expect(mocks.couponFindOne).toHaveBeenCalledWith({
        code: "SAVE10",
      });

      expect(mocks.couponFindOneSession).toHaveBeenCalledWith(session);
    });

    it("should reject a malformed transaction session", async () => {
      await expect(
        createInvoice({
          ...validInvoiceData(),
          session: {},
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "TRANSACTION_SESSION_REQUIRED",
      });

      expect(mocks.getActivePricingForTarget).not.toHaveBeenCalled();
      expect(mocks.invoiceSave).not.toHaveBeenCalled();
    });

    it("should reject an inactive transaction session", async () => {
      const session = {
        inTransaction: vi.fn(() => false),
      };

      await expect(
        createInvoice({
          ...validInvoiceData(),
          session,
        }),
      ).rejects.toMatchObject({
        statusCode: 409,
        code: "TRANSACTION_NOT_ACTIVE",
      });

      expect(mocks.getActivePricingForTarget).not.toHaveBeenCalled();
      expect(mocks.invoiceSave).not.toHaveBeenCalled();
    });
  });

  describe("calculateCouponDiscount through createInvoice", () => {
    it("should create an invoice without a coupon", async () => {
      const result = await createInvoice(validInvoiceData());

      expect(result.coupon).toBeNull();
      expect(result.couponSnapshot).toBeNull();
      expect(result.discount.amount).toBe(0);
      expect(result.expiresAt).toBeNull();

      expect(mocks.couponFindOne).not.toHaveBeenCalled();
    });

    it("should expire a coupon invoice after 24 hours by default", async () => {
      mocks.couponFindOne.mockResolvedValue(createCoupon());

      const result = await createInvoice({
        ...validInvoiceData(),
        couponCode: "SAVE10",
        session: createActiveSession(),
      });

      expect(result.issuedAt).toBeInstanceOf(Date);
      expect(result.expiresAt).toBeInstanceOf(Date);

      expect(result.expiresAt.getTime() - result.issuedAt.getTime()).toBe(
        24 * 60 * 60 * 1000,
      );
    });

    it("should reject an unknown coupon", async () => {
      mocks.couponFindOne.mockResolvedValue(null);

      await expect(
        createInvoice({
          ...validInvoiceData(),
          couponCode: "MISSING",
          session: createActiveSession(),
        }),
      ).rejects.toMatchObject({
        statusCode: 404,
        code: "COUPON_NOT_FOUND",
      });
    });

    it("should reject an inactive coupon", async () => {
      mocks.couponFindOne.mockResolvedValue(createCoupon({ isActive: false }));

      await expect(
        createInvoice({
          ...validInvoiceData(),
          couponCode: "SAVE10",
          session: createActiveSession(),
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "COUPON_INACTIVE",
      });
    });

    it("should reject a coupon that has not started", async () => {
      mocks.couponFindOne.mockResolvedValue(
        createCoupon({
          validFrom: new Date("2099-01-01T00:00:00.000Z"),
        }),
      );

      await expect(
        createInvoice({
          ...validInvoiceData(),
          couponCode: "SAVE10",
          session: createActiveSession(),
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "COUPON_NOT_STARTED",
      });
    });

    it("should reject an expired coupon", async () => {
      mocks.couponFindOne.mockResolvedValue(
        createCoupon({
          validUntil: new Date("2020-01-01T00:00:00.000Z"),
        }),
      );

      await expect(
        createInvoice({
          ...validInvoiceData(),
          couponCode: "SAVE10",
          session: createActiveSession(),
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "COUPON_EXPIRED",
      });
    });

    it("should reject a coupon that reached its usage limit", async () => {
      mocks.couponFindOne.mockResolvedValue(
        createCoupon({
          usageLimit: 5,
          usageCount: 5,
        }),
      );

      await expect(
        createInvoice({
          ...validInvoiceData(),
          couponCode: "SAVE10",
          session: createActiveSession(),
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "COUPON_USAGE_LIMIT_REACHED",
      });
    });

    it("should reject a coupon with a different currency", async () => {
      mocks.couponFindOne.mockResolvedValue(createCoupon({ currency: "LBP" }));

      await expect(
        createInvoice({
          ...validInvoiceData(),
          couponCode: "SAVE10",
          session: createActiveSession(),
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "COUPON_CURRENCY_MISMATCH",
      });
    });

    it("should reject a coupon when eligible items do not meet minimum purchase", async () => {
      mocks.couponFindOne.mockResolvedValue(
        createCoupon({
          applicableTargets: ["other"],
          minimumPurchase: 2000,
        }),
      );

      await expect(
        createInvoice({
          ...validInvoiceData(),
          couponCode: "SAVE10",
          session: createActiveSession(),
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "COUPON_MINIMUM_PURCHASE",
      });
    });

    it("should apply a percentage coupon to eligible items only", async () => {
      mocks.getActivePricingForTarget.mockImplementation(async (target) =>
        createPricing({
          amount: target === "other" ? 5000 : 3000,
        }),
      );

      mocks.couponFindOne.mockResolvedValue(
        createCoupon({
          applicableTargets: ["other"],
          discountRateBps: 1000,
        }),
      );

      const result = await createInvoice({
        userId: USER_ID,
        currency: "USD",
        couponCode: "SAVE10",
        session: createActiveSession(),
        items: [
          {
            target: "other",
            description: "Eligible item",
          },
          {
            target: "service",
            description: "Non eligible item",
          },
        ],
      });

      expect(result.subtotal.amount).toBe(8000);
      expect(result.discount.amount).toBe(500);
      expect(result.total.amount).toBe(7500);
    });

    it("should reject a coupon when no invoice items are eligible", async () => {
      mocks.couponFindOne.mockResolvedValue(
        createCoupon({
          applicableTargets: ["property_listing"],
        }),
      );

      await expect(
        createInvoice({
          ...validInvoiceData(),
          couponCode: "SAVE10",
          session: createActiveSession(),
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "COUPON_NO_ELIGIBLE_ITEMS",
      });
    });

    it("should apply a coupon to all items when applicableTargets is empty", async () => {
      mocks.getActivePricingForTarget.mockResolvedValue(
        createPricing({ amount: 5000 }),
      );

      mocks.couponFindOne.mockResolvedValue(
        createCoupon({
          applicableTargets: [],
          discountRateBps: 1000,
        }),
      );

      const result = await createInvoice({
        ...validInvoiceData(),
        couponCode: "SAVE10",
        session: createActiveSession(),
      });

      expect(result.discount.amount).toBe(500);
      expect(result.total.amount).toBe(4500);
    });

    it("should apply a fixed coupon without exceeding eligible subtotal", async () => {
      mocks.getActivePricingForTarget.mockResolvedValue(
        createPricing({ amount: 3000 }),
      );

      mocks.couponFindOne.mockResolvedValue(
        createCoupon({
          type: "fixed",
          discountRateBps: null,
          discountAmount: 5000,
          applicableTargets: ["other"],
        }),
      );

      const result = await createInvoice({
        ...validInvoiceData(),
        couponCode: "SAVE10",
        session: createActiveSession(),
      });

      expect(result.discount.amount).toBe(3000);
      expect(result.total.amount).toBe(0);
    });

    it("should apply maximum discount to a percentage coupon", async () => {
      mocks.getActivePricingForTarget.mockResolvedValue(
        createPricing({ amount: 10000 }),
      );

      mocks.couponFindOne.mockResolvedValue(
        createCoupon({
          discountRateBps: 5000,
          maximumDiscount: 1000,
        }),
      );

      const result = await createInvoice({
        ...validInvoiceData(),
        couponCode: "SAVE10",
        session: createActiveSession(),
      });

      expect(result.discount.amount).toBe(1000);
    });

    it("should save a fixed coupon discount snapshot as Money", async () => {
      mocks.couponFindOne.mockResolvedValue(
        createCoupon({
          type: "fixed",
          discountRateBps: null,
          discountAmount: 500,
        }),
      );

      const result = await createInvoice({
        ...validInvoiceData(),
        couponCode: "SAVE10",
        session: createActiveSession(),
      });

      expect(result.couponSnapshot.discountAmount).toEqual({
        amount: 500,
        currency: "USD",
      });
    });

    it("should not increment coupon usage when creating an invoice", async () => {
      const coupon = createCoupon();
      const session = createActiveSession();
      mocks.couponFindOne.mockResolvedValue(coupon);

      await createInvoice({
        ...validInvoiceData(),
        session,
        couponCode: coupon.code,
        items: validInvoiceData().items,
      });

      expect(coupon.usageCount).toBe(0);
    });
  });

  describe("getInvoiceById", () => {
    it("should return an invoice by ID", async () => {
      const invoice = createInvoiceDocument();

      mocks.invoiceFindById.mockResolvedValue(invoice);

      const result = await getInvoiceById(INVOICE_ID);

      expect(result).toBe(invoice);

      expect(mocks.invoiceFindById).toHaveBeenCalledWith(INVOICE_ID);
    });

    it("should reject an invalid invoice ID", async () => {
      await expect(getInvoiceById("invalid-id")).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_OBJECT_ID",
      });

      expect(mocks.invoiceFindById).not.toHaveBeenCalled();
    });

    it("should reject when the invoice does not exist", async () => {
      mocks.invoiceFindById.mockResolvedValue(null);

      await expect(getInvoiceById(INVOICE_ID)).rejects.toMatchObject({
        statusCode: 404,
        code: "INVOICE_NOT_FOUND",
      });
    });
  });

  describe("getInvoiceByNumber", () => {
    it("should return an invoice by invoice number", async () => {
      const invoice = createInvoiceDocument();

      mocks.invoiceFindOne.mockResolvedValue(invoice);

      const result = await getInvoiceByNumber("inv-20260601-abcdef1234567890");

      expect(result).toBe(invoice);

      expect(mocks.invoiceFindOne).toHaveBeenCalledWith({
        invoiceNumber: "INV-20260601-ABCDEF1234567890",
      });
    });

    it("should reject an empty invoice number", async () => {
      await expect(getInvoiceByNumber(" ")).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_INVOICE_NUMBER",
      });
    });

    it("should reject when the invoice number does not exist", async () => {
      mocks.invoiceFindOne.mockResolvedValue(null);

      await expect(getInvoiceByNumber("INV-MISSING")).rejects.toMatchObject({
        statusCode: 404,
        code: "INVOICE_NOT_FOUND",
      });
    });
  });

  describe("listInvoices", () => {
    it("should return invoices sorted by creation date", async () => {
      const invoices = [
        createInvoiceDocument(),
        createInvoiceDocument({
          _id: "65a000000000000000000006",
        }),
      ];

      const query = createSortedQuery(invoices);

      mocks.invoiceFind.mockReturnValue(query);

      const result = await listInvoices();

      expect(result).toEqual(invoices);
      expect(mocks.invoiceFind).toHaveBeenCalledWith({});

      expect(query.sort).toHaveBeenCalledWith({
        createdAt: -1,
      });
    });

    it("should filter invoices by user ID and status", async () => {
      const query = createSortedQuery([]);

      mocks.invoiceFind.mockReturnValue(query);

      await listInvoices({
        userId: USER_ID,
        status: "open",
      });

      expect(mocks.invoiceFind).toHaveBeenCalledWith({
        user: USER_ID,
        status: "open",
      });
    });

    it("should reject unsupported filters", async () => {
      await expect(
        listInvoices({
          unexpectedFilter: true,
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "UNSUPPORTED_FIELDS",
      });

      expect(mocks.invoiceFind).not.toHaveBeenCalled();
    });

    it("should reject an invalid status", async () => {
      await expect(
        listInvoices({
          status: "invalid",
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_INVOICE_STATUS",
      });
    });

    it("should reject an invalid user ID filter", async () => {
      await expect(
        listInvoices({
          userId: "invalid-id",
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_OBJECT_ID",
      });
    });
  });

  describe("recordInvoicePayment", () => {
    const session = {
      inTransaction: vi.fn(() => true),
    };

    const validPayment = {
      invoiceId: INVOICE_ID,
      amount: {
        amount: 1000,
        currency: "USD",
      },
      session,
    };

    beforeEach(() => {
      session.inTransaction.mockReturnValue(true);
    });

    it("should fully pay an open invoice", async () => {
      const invoice = createInvoiceDocument();

      mocks.invoiceFindById.mockResolvedValue(invoice);

      const result = await recordInvoicePayment(validPayment);

      expect(result.amountPaid.amount).toBe(1000);
      expect(result.amountDue.amount).toBe(0);
      expect(result.status).toBe("paid");
      expect(result.paidAt).toBeInstanceOf(Date);

      expect(invoice.save).toHaveBeenCalledWith({ session });
    });

    it("should partially pay an invoice", async () => {
      const invoice = createInvoiceDocument();

      mocks.invoiceFindById.mockResolvedValue(invoice);

      const result = await recordInvoicePayment({
        ...validPayment,
        amount: {
          amount: 400,
          currency: "USD",
        },
      });

      expect(result.amountPaid.amount).toBe(400);
      expect(result.amountDue.amount).toBe(600);
      expect(result.status).toBe("partially_paid");
      expect(result.paidAt).toBeNull();
    });

    it("should support multiple payments against the same invoice", async () => {
      const invoice = createInvoiceDocument({
        amountPaid: {
          amount: 400,
          currency: "USD",
        },
        amountDue: {
          amount: 600,
          currency: "USD",
        },
        status: "partially_paid",
      });

      mocks.invoiceFindById.mockResolvedValue(invoice);

      const result = await recordInvoicePayment({
        ...validPayment,
        amount: {
          amount: 600,
          currency: "USD",
        },
      });

      expect(result.amountPaid.amount).toBe(1000);
      expect(result.amountDue.amount).toBe(0);
      expect(result.status).toBe("paid");
      expect(result.paidAt).toBeInstanceOf(Date);
    });

    it("should allow payment of an overdue invoice", async () => {
      const invoice = createInvoiceDocument({
        status: "overdue",
      });

      mocks.invoiceFindById.mockResolvedValue(invoice);

      const result = await recordInvoicePayment({
        ...validPayment,
        amount: {
          amount: 300,
          currency: "USD",
        },
      });

      expect(result.status).toBe("partially_paid");
    });

    it("should reject an invalid payment amount", async () => {
      await expect(
        recordInvoicePayment({
          ...validPayment,
          amount: {
            amount: 0,
            currency: "USD",
          },
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_AMOUNT",
      });

      expect(mocks.invoiceFindById).not.toHaveBeenCalled();
    });

    it("should reject a currency mismatch", async () => {
      const invoice = createInvoiceDocument();

      mocks.invoiceFindById.mockResolvedValue(invoice);

      await expect(
        recordInvoicePayment({
          ...validPayment,
          amount: {
            amount: 100,
            currency: "LBP",
          },
        }),
      ).rejects.toMatchObject({
        statusCode: 409,
        code: "PAYMENT_CURRENCY_MISMATCH",
      });

      expect(invoice.save).not.toHaveBeenCalled();
    });

    it("should reject a payment exceeding the outstanding balance", async () => {
      const invoice = createInvoiceDocument();

      mocks.invoiceFindById.mockResolvedValue(invoice);

      await expect(
        recordInvoicePayment({
          ...validPayment,
          amount: {
            amount: 1001,
            currency: "USD",
          },
        }),
      ).rejects.toMatchObject({
        statusCode: 409,
        code: "PAYMENT_EXCEEDS_AMOUNT_DUE",
      });

      expect(invoice.save).not.toHaveBeenCalled();
    });

    it.each(["draft", "paid", "void", "refunded"])(
      "should reject payment for an invoice with status %s",
      async (status) => {
        const invoice = createInvoiceDocument({ status });

        mocks.invoiceFindById.mockResolvedValue(invoice);

        await expect(recordInvoicePayment(validPayment)).rejects.toMatchObject({
          statusCode: 409,
          code: "INVOICE_NOT_PAYABLE",
        });

        expect(invoice.save).not.toHaveBeenCalled();
      },
    );

    it("should reject a missing transaction session", async () => {
      await expect(
        recordInvoicePayment({
          invoiceId: INVOICE_ID,
          amount: {
            amount: 100,
            currency: "USD",
          },
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "TRANSACTION_SESSION_REQUIRED",
      });
    });

    it("should reject an inactive transaction session", async () => {
      session.inTransaction.mockReturnValue(false);

      await expect(recordInvoicePayment(validPayment)).rejects.toMatchObject({
        statusCode: 409,
        code: "TRANSACTION_NOT_ACTIVE",
      });

      expect(mocks.invoiceFindById).not.toHaveBeenCalled();
    });
  });

  describe("voidInvoice", () => {
    it("should void an open invoice without payments", async () => {
      const invoice = createInvoiceDocument();

      mocks.invoiceFindById.mockResolvedValue(invoice);

      const result = await voidInvoice(INVOICE_ID);

      expect(result.status).toBe("void");
      expect(result.voidedAt).toBeInstanceOf(Date);

      expect(invoice.save).toHaveBeenCalledWith({
        session: transactionSession,
      });

      expect(transactionSession.withTransaction).toHaveBeenCalledTimes(1);
      expect(transactionSession.endSession).toHaveBeenCalledTimes(1);

      expect(mocks.releaseCouponReservation).not.toHaveBeenCalled();
    });

    it("should void a draft invoice without payments", async () => {
      const invoice = createInvoiceDocument({
        status: INVOICE_STATUSES.DRAFT,
      });

      mocks.invoiceFindById.mockResolvedValue(invoice);

      const result = await voidInvoice(INVOICE_ID);

      expect(result.status).toBe("void");
      expect(invoice.save).toHaveBeenCalledTimes(1);
    });

    it("should release the coupon reservation before saving the invoice", async () => {
      const invoice = createInvoiceDocument({
        coupon: COUPON_ID,
      });

      mocks.invoiceFindById.mockResolvedValue(invoice);

      await voidInvoice(INVOICE_ID);

      expect(mocks.releaseCouponReservation).toHaveBeenCalledWith({
        invoice,
        session: transactionSession,
        reason: "invoice_voided",
      });

      expect(invoice.save).toHaveBeenCalledWith({
        session: transactionSession,
      });

      expect(
        mocks.releaseCouponReservation.mock.invocationCallOrder[0],
      ).toBeLessThan(invoice.save.mock.invocationCallOrder[0]);
    });

    it("should use an externally provided transaction session", async () => {
      const invoice = createInvoiceDocument();
      const session = createActiveSession();

      mocks.invoiceFindById.mockResolvedValue(invoice);

      await voidInvoice(INVOICE_ID, { session });

      expect(mocks.invoiceFindByIdSession).toHaveBeenCalledWith(session);

      expect(invoice.save).toHaveBeenCalledWith({ session });

      expect(mongoose.startSession).not.toHaveBeenCalled();
    });

    it("should reject voiding an invoice with payments", async () => {
      const invoice = createInvoiceDocument({
        amountPaid: {
          amount: 100,
          currency: "USD",
        },
      });

      mocks.invoiceFindById.mockResolvedValue(invoice);

      await expect(voidInvoice(INVOICE_ID)).rejects.toMatchObject({
        statusCode: 409,
        code: "INVOICE_HAS_PAYMENTS",
      });

      expect(invoice.save).not.toHaveBeenCalled();
      expect(mocks.releaseCouponReservation).not.toHaveBeenCalled();
    });

    it("should reject voiding an invoice in an unsupported status", async () => {
      const invoice = createInvoiceDocument({
        status: INVOICE_STATUSES.PAID,
      });

      mocks.invoiceFindById.mockResolvedValue(invoice);

      await expect(voidInvoice(INVOICE_ID)).rejects.toMatchObject({
        statusCode: 409,
        code: "INVOICE_CANNOT_BE_VOIDED",
      });

      expect(invoice.save).not.toHaveBeenCalled();
      expect(mocks.releaseCouponReservation).not.toHaveBeenCalled();
    });

    it("should end the transaction session when an operation fails", async () => {
      const invoice = createInvoiceDocument({
        coupon: COUPON_ID,
      });

      mocks.invoiceFindById.mockResolvedValue(invoice);

      mocks.releaseCouponReservation.mockRejectedValue(
        new Error("Reservation release failed"),
      );

      await expect(voidInvoice(INVOICE_ID)).rejects.toThrow(
        "Reservation release failed",
      );

      expect(invoice.save).not.toHaveBeenCalled();
      expect(transactionSession.endSession).toHaveBeenCalledTimes(1);
    });
  });

  describe("expireInvoice", () => {
    const expirationDate = new Date("2026-06-01T12:00:00.000Z");

    const referenceDate = new Date("2026-06-02T12:00:00.000Z");

    it("should expire an unpaid invoice after expiresAt", async () => {
      const invoice = createInvoiceDocument({
        expiresAt: expirationDate,
      });

      mocks.invoiceFindById.mockResolvedValue(invoice);

      const result = await expireInvoice(INVOICE_ID, {
        at: referenceDate,
      });

      expect(result.status).toBe(INVOICE_STATUSES.EXPIRED);

      expect(invoice.save).toHaveBeenCalledWith({
        session: transactionSession,
      });
    });

    it("should release the coupon reservation when expiring an invoice", async () => {
      const invoice = createInvoiceDocument({
        coupon: COUPON_ID,
        expiresAt: expirationDate,
      });

      mocks.invoiceFindById.mockResolvedValue(invoice);

      await expireInvoice(INVOICE_ID, {
        at: referenceDate,
      });

      expect(mocks.releaseCouponReservation).toHaveBeenCalledWith({
        invoice,
        session: transactionSession,
        reason: "invoice_expired",
      });
    });

    it("should not expire an invoice before expiresAt", async () => {
      const invoice = createInvoiceDocument({
        expiresAt: referenceDate,
      });

      mocks.invoiceFindById.mockResolvedValue(invoice);

      const result = await expireInvoice(INVOICE_ID, {
        at: expirationDate,
      });

      expect(result.status).toBe(INVOICE_STATUSES.OPEN);

      expect(invoice.save).not.toHaveBeenCalled();
      expect(mocks.releaseCouponReservation).not.toHaveBeenCalled();
    });

    it("should not expire an invoice without expiresAt", async () => {
      const invoice = createInvoiceDocument({
        expiresAt: null,
      });

      mocks.invoiceFindById.mockResolvedValue(invoice);

      const result = await expireInvoice(INVOICE_ID, {
        at: referenceDate,
      });

      expect(result.status).toBe(INVOICE_STATUSES.OPEN);
      expect(invoice.save).not.toHaveBeenCalled();
    });

    it("should not expire an invoice merely because its dueDate has passed", async () => {
      const invoice = createInvoiceDocument({
        dueDate: expirationDate,
        expiresAt: referenceDate,
      });

      mocks.invoiceFindById.mockResolvedValue(invoice);

      const result = await expireInvoice(INVOICE_ID, {
        at: expirationDate,
      });

      expect(result.status).toBe(INVOICE_STATUSES.OPEN);
      expect(invoice.save).not.toHaveBeenCalled();
      expect(mocks.releaseCouponReservation).not.toHaveBeenCalled();
    });

    it("should not expire a partially paid invoice", async () => {
      const invoice = createInvoiceDocument({
        amountPaid: {
          amount: 100,
          currency: "USD",
        },
        status: INVOICE_STATUSES.PARTIALLY_PAID,
        expiresAt: expirationDate,
        coupon: COUPON_ID,
      });

      mocks.invoiceFindById.mockResolvedValue(invoice);

      const result = await expireInvoice(INVOICE_ID, {
        at: referenceDate,
      });

      expect(result.status).toBe(INVOICE_STATUSES.PARTIALLY_PAID);

      expect(invoice.save).not.toHaveBeenCalled();
      expect(mocks.releaseCouponReservation).not.toHaveBeenCalled();
    });

    it("should return an already expired invoice without releasing again", async () => {
      const invoice = createInvoiceDocument({
        status: INVOICE_STATUSES.EXPIRED,
        coupon: COUPON_ID,
        expiresAt: expirationDate,
      });

      mocks.invoiceFindById.mockResolvedValue(invoice);

      const result = await expireInvoice(INVOICE_ID, {
        at: referenceDate,
      });

      expect(result).toBe(invoice);

      expect(invoice.save).not.toHaveBeenCalled();
      expect(mocks.releaseCouponReservation).not.toHaveBeenCalled();
    });

    it("should reject an invalid expiration reference date", async () => {
      await expect(
        expireInvoice(INVOICE_ID, {
          at: "invalid-date",
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_EXPIRATION_DATE",
      });

      expect(mocks.invoiceFindById).not.toHaveBeenCalled();
    });

    it("should use an externally provided transaction session", async () => {
      const invoice = createInvoiceDocument({
        expiresAt: expirationDate,
      });

      const session = createActiveSession();

      mocks.invoiceFindById.mockResolvedValue(invoice);

      await expireInvoice(INVOICE_ID, {
        at: referenceDate,
        session,
      });

      expect(mocks.invoiceFindByIdSession).toHaveBeenCalledWith(session);

      expect(invoice.save).toHaveBeenCalledWith({ session });

      expect(mongoose.startSession).not.toHaveBeenCalled();
    });
  });
});
