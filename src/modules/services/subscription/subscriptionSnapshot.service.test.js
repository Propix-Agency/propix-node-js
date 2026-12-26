import mongoose from "mongoose";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  entitlementFind: vi.fn(),
  entitlementFindSession: vi.fn(),
}));

vi.mock("../../models/subscription/entitlement.model.js", () => ({
  default: {
    find: (...args) => mocks.entitlementFind(...args),
  },
}));

import {
  buildSubscriptionEntitlementsSnapshot,
  cloneLocalizedValue,
} from "./subscriptionSnapshot.service.js";

const { Types } = mongoose;

function createEntitlement(overrides = {}) {
  return {
    _id: new Types.ObjectId(),
    key: "featured_listing",
    name: {
      en: "Featured Listing",
      ar: "إعلان مميز",
    },
    description: {
      en: "Featured property listing",
      ar: "إعلان عقاري مميز",
    },
    value_type: "number",
    aggregation_policy: "highest",
    unit: "property",
    is_active: true,
    ...overrides,
  };
}

function createPlanEntitlement(entitlement, value = 5) {
  return {
    entitlement_id: entitlement._id,
    value,
  };
}

function createSessionQuery(result) {
  return {
    session: vi.fn().mockResolvedValue(result),
  };
}

describe("Subscription Snapshot Service", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.entitlementFind.mockResolvedValue([]);
    mocks.entitlementFindSession.mockReset();

    mocks.entitlementFind.mockImplementation(() => ({
      then(resolve, reject) {
        return Promise.resolve([]).then(resolve, reject);
      },
      session: (...args) => mocks.entitlementFindSession(...args),
    }));

    mocks.entitlementFindSession.mockImplementation(() => ({
      then(resolve, reject) {
        return Promise.resolve([]).then(resolve, reject);
      },
    }));
  });

  describe("cloneLocalizedValue", () => {
    it("should return null for null or undefined values", () => {
      expect(cloneLocalizedValue(null)).toBeNull();
      expect(cloneLocalizedValue(undefined)).toBeNull();
    });

    it("should clone a plain localized object", () => {
      const value = {
        en: "Basic Plan",
        ar: "الخطة الأساسية",
      };

      const result = cloneLocalizedValue(value);

      expect(result).toEqual(value);
      expect(result).not.toBe(value);
    });

    it("should convert a Map into a plain object", () => {
      const value = new Map([
        ["en", "Basic Plan"],
        ["ar", "الخطة الأساسية"],
      ]);

      expect(cloneLocalizedValue(value)).toEqual({
        en: "Basic Plan",
        ar: "الخطة الأساسية",
      });
    });

    it("should preserve primitive values", () => {
      expect(cloneLocalizedValue("Basic Plan")).toBe("Basic Plan");
      expect(cloneLocalizedValue(10)).toBe(10);
      expect(cloneLocalizedValue(true)).toBe(true);
    });

    it("should convert array values into plain objects", () => {
      const value = ["en", "ar"];

      expect(cloneLocalizedValue(value)).toEqual({
        0: "en",
        1: "ar",
      });
    });
  });

  describe("buildSubscriptionEntitlementsSnapshot", () => {
    it("should return an empty array when the plan has no entitlements", async () => {
      const result = await buildSubscriptionEntitlementsSnapshot({
        entitlements: [],
      });

      expect(result).toEqual([]);
      expect(mocks.entitlementFind).not.toHaveBeenCalled();
    });

    it("should return an empty array when entitlements are undefined", async () => {
      const result = await buildSubscriptionEntitlementsSnapshot({});

      expect(result).toEqual([]);
      expect(mocks.entitlementFind).not.toHaveBeenCalled();
    });

    it("should reject invalid plan entitlements", async () => {
      await expect(
        buildSubscriptionEntitlementsSnapshot({
          entitlements: "invalid",
        }),
      ).rejects.toMatchObject({
        statusCode: 409,
        code: "SUBSCRIPTION_PLAN_ENTITLEMENTS_INVALID",
      });

      expect(mocks.entitlementFind).not.toHaveBeenCalled();
    });

    it("should reject a null entitlement item", async () => {
      await expect(
        buildSubscriptionEntitlementsSnapshot({
          entitlements: [null],
        }),
      ).rejects.toMatchObject({
        statusCode: 409,
        code: "SUBSCRIPTION_PLAN_ENTITLEMENT_REFERENCE_INVALID",
      });

      expect(mocks.entitlementFind).not.toHaveBeenCalled();
    });

    it("should reject an invalid entitlement reference", async () => {
      await expect(
        buildSubscriptionEntitlementsSnapshot({
          entitlements: [
            {
              entitlement_id: "invalid-object-id",
              value: 5,
            },
          ],
        }),
      ).rejects.toMatchObject({
        statusCode: 409,
        code: "SUBSCRIPTION_PLAN_ENTITLEMENT_REFERENCE_INVALID",
      });

      expect(mocks.entitlementFind).not.toHaveBeenCalled();
    });

    it("should reject duplicate entitlement references", async () => {
      const entitlement = createEntitlement();

      await expect(
        buildSubscriptionEntitlementsSnapshot({
          entitlements: [
            createPlanEntitlement(entitlement, 5),
            createPlanEntitlement(entitlement, 10),
          ],
        }),
      ).rejects.toMatchObject({
        statusCode: 409,
        code: "SUBSCRIPTION_PLAN_DUPLICATE_ENTITLEMENTS",
      });

      expect(mocks.entitlementFind).not.toHaveBeenCalled();
    });

    it("should query entitlements using their IDs", async () => {
      const entitlement = createEntitlement();

      mocks.entitlementFind.mockResolvedValue([entitlement]);

      await buildSubscriptionEntitlementsSnapshot({
        entitlements: [createPlanEntitlement(entitlement)],
      });

      expect(mocks.entitlementFind).toHaveBeenCalledWith({
        _id: {
          $in: [entitlement._id],
        },
      });
    });

    it("should build a complete entitlement snapshot", async () => {
      const entitlement = createEntitlement();

      mocks.entitlementFind.mockResolvedValue([entitlement]);

      const result = await buildSubscriptionEntitlementsSnapshot({
        entitlements: [createPlanEntitlement(entitlement, 5)],
      });

      expect(result).toEqual([
        {
          entitlement_id: entitlement._id,
          key: "featured_listing",
          name: {
            en: "Featured Listing",
            ar: "إعلان مميز",
          },
          description: {
            en: "Featured property listing",
            ar: "إعلان عقاري مميز",
          },
          value_type: "number",
          aggregation_policy: "highest",
          unit: "property",
          value: 5,
        },
      ]);
    });

    it("should clone localized entitlement data", async () => {
      const entitlement = createEntitlement();

      mocks.entitlementFind.mockResolvedValue([entitlement]);

      const result = await buildSubscriptionEntitlementsSnapshot({
        entitlements: [createPlanEntitlement(entitlement)],
      });

      expect(result[0].name).not.toBe(entitlement.name);
      expect(result[0].description).not.toBe(entitlement.description);

      result[0].name.en = "Changed Name";

      expect(entitlement.name.en).toBe("Featured Listing");
    });

    it("should support localized values stored as Maps", async () => {
      const entitlement = createEntitlement({
        name: new Map([
          ["en", "Featured Listing"],
          ["ar", "إعلان مميز"],
        ]),
        description: new Map([["en", "Featured property listing"]]),
      });

      mocks.entitlementFind.mockResolvedValue([entitlement]);

      const result = await buildSubscriptionEntitlementsSnapshot({
        entitlements: [createPlanEntitlement(entitlement)],
      });

      expect(result[0].name).toEqual({
        en: "Featured Listing",
        ar: "إعلان مميز",
      });

      expect(result[0].description).toEqual({
        en: "Featured property listing",
      });
    });

    it("should use null when the entitlement unit is undefined", async () => {
      const entitlement = createEntitlement({
        unit: undefined,
      });

      mocks.entitlementFind.mockResolvedValue([entitlement]);

      const result = await buildSubscriptionEntitlementsSnapshot({
        entitlements: [createPlanEntitlement(entitlement)],
      });

      expect(result[0].unit).toBeNull();
    });

    it("should reject a missing entitlement", async () => {
      const entitlement = createEntitlement();

      mocks.entitlementFind.mockResolvedValue([]);

      await expect(
        buildSubscriptionEntitlementsSnapshot({
          entitlements: [createPlanEntitlement(entitlement)],
        }),
      ).rejects.toMatchObject({
        statusCode: 409,
        code: "SUBSCRIPTION_PLAN_ENTITLEMENT_NOT_FOUND",
      });
    });

    it("should reject an inactive entitlement", async () => {
      const entitlement = createEntitlement({
        is_active: false,
      });

      mocks.entitlementFind.mockResolvedValue([entitlement]);

      await expect(
        buildSubscriptionEntitlementsSnapshot({
          entitlements: [createPlanEntitlement(entitlement)],
        }),
      ).rejects.toMatchObject({
        statusCode: 409,
        code: "SUBSCRIPTION_PLAN_ENTITLEMENT_INACTIVE",
      });
    });

    it("should accept a valid boolean entitlement", async () => {
      const entitlement = createEntitlement({
        value_type: "boolean",
        aggregation_policy: "any",
        unit: null,
      });

      mocks.entitlementFind.mockResolvedValue([entitlement]);

      const result = await buildSubscriptionEntitlementsSnapshot({
        entitlements: [createPlanEntitlement(entitlement, true)],
      });

      expect(result[0].value).toBe(true);
    });

    it("should reject an invalid boolean entitlement value", async () => {
      const entitlement = createEntitlement({
        value_type: "boolean",
        aggregation_policy: "any",
        unit: null,
      });

      mocks.entitlementFind.mockResolvedValue([entitlement]);

      await expect(
        buildSubscriptionEntitlementsSnapshot({
          entitlements: [createPlanEntitlement(entitlement, 1)],
        }),
      ).rejects.toMatchObject({
        statusCode: 409,
        code: "SUBSCRIPTION_PLAN_ENTITLEMENT_VALUE_INVALID",
      });
    });

    it.each([
      ["negative number", -1],
      ["decimal number", 1.5],
      ["unsafe integer", Number.MAX_SAFE_INTEGER + 1],
      ["string number", "5"],
      ["NaN", NaN],
      ["infinity", Infinity],
    ])("should reject an invalid numeric value: %s", async (_, value) => {
      const entitlement = createEntitlement();

      mocks.entitlementFind.mockResolvedValue([entitlement]);

      await expect(
        buildSubscriptionEntitlementsSnapshot({
          entitlements: [createPlanEntitlement(entitlement, value)],
        }),
      ).rejects.toMatchObject({
        statusCode: 409,
        code: "SUBSCRIPTION_PLAN_ENTITLEMENT_VALUE_INVALID",
      });
    });

    it("should accept a zero numeric value", async () => {
      const entitlement = createEntitlement();

      mocks.entitlementFind.mockResolvedValue([entitlement]);

      const result = await buildSubscriptionEntitlementsSnapshot({
        entitlements: [createPlanEntitlement(entitlement, 0)],
      });

      expect(result[0].value).toBe(0);
    });

    it("should reject an invalid aggregation policy", async () => {
      const entitlement = createEntitlement({
        value_type: "boolean",
        aggregation_policy: "highest",
        unit: null,
      });

      mocks.entitlementFind.mockResolvedValue([entitlement]);

      await expect(
        buildSubscriptionEntitlementsSnapshot({
          entitlements: [createPlanEntitlement(entitlement, true)],
        }),
      ).rejects.toMatchObject({
        statusCode: 409,
        code: "SUBSCRIPTION_PLAN_ENTITLEMENT_POLICY_INVALID",
      });
    });

    it("should reject an unsupported entitlement value type", async () => {
      const entitlement = createEntitlement({
        value_type: "unsupported",
      });

      mocks.entitlementFind.mockResolvedValue([entitlement]);

      await expect(
        buildSubscriptionEntitlementsSnapshot({
          entitlements: [createPlanEntitlement(entitlement, 5)],
        }),
      ).rejects.toMatchObject({
        statusCode: 409,
        code: "SUBSCRIPTION_PLAN_ENTITLEMENT_VALUE_INVALID",
      });
    });

    it("should use the provided database session", async () => {
      const session = { id: "test-session" };
      const entitlement = createEntitlement();

      mocks.entitlementFindSession.mockResolvedValue([entitlement]);

      const query = createSessionQuery([entitlement]);
      mocks.entitlementFind.mockReturnValue(query);

      await buildSubscriptionEntitlementsSnapshot(
        {
          entitlements: [createPlanEntitlement(entitlement)],
        },
        session,
      );

      expect(query.session).toHaveBeenCalledWith(session);
    });

    it("should not use a database session when none is provided", async () => {
      const entitlement = createEntitlement();

      mocks.entitlementFind.mockResolvedValue([entitlement]);

      await buildSubscriptionEntitlementsSnapshot({
        entitlements: [createPlanEntitlement(entitlement)],
      });

      expect(mocks.entitlementFindSession).not.toHaveBeenCalled();
    });
  });
});
