
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  save: vi.fn(),
  findById: vi.fn(),
  findOne: vi.fn(),
  find: vi.fn(),
}));

vi.mock("../../models/financial/pricing.model.js", () => {
  class Pricing {
    constructor(data) {
      Object.assign(this, data);
    }

    save() {
      return mocks.save(this);
    }

    static findById(id) {
      return mocks.findById(id);
    }

    static findOne(query) {
      return mocks.findOne(query);
    }

    static find(query) {
      return mocks.find(query);
    }
  }

  return { default: Pricing };
});

import {
  createPricing,
  getPricingById,
  getPricingByCode,
  listPricing,
  updatePricing,
  setPricingActiveStatus,
  getActivePricingForTarget,
} from "./pricing.service.js";

const VALID_ID = "65a000000000000000000001";
const VALID_TARGET = "other";

function createDocument(overrides = {}) {
  return {
    _id: VALID_ID,
    code: "test_pricing",
    name: "Test Pricing",
    target: VALID_TARGET,
    type: "fixed",
    amount: 1000,
    currency: "USD",
    isActive: true,
    effectiveFrom: new Date("2026-01-01T00:00:00.000Z"),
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
  const query = {
    session: vi.fn(function () {
      return this;
    }),

    sort: vi.fn().mockResolvedValue(result),
  };

  return query;
}

describe("Pricing Service", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.save.mockImplementation(async (document) => document);
    mocks.findById.mockResolvedValue(null);
    mocks.findOne.mockResolvedValue(null);
    mocks.find.mockReturnValue(createSortedQuery([]));
  });

  describe("createPricing", () => {
    it("should create a pricing record", async () => {
      const data = {
        code: "test_pricing",
        name: "Test Pricing",
        target: VALID_TARGET,
        type: "fixed",
        amount: 1000,
        currency: "USD",
      };

      const result = await createPricing(data);

      expect(result).toBeDefined();
      expect(result.code).toBe(data.code);
      expect(mocks.save).toHaveBeenCalledTimes(1);
    });

    it("should reject non-object input", async () => {
      await expect(createPricing(null)).rejects.toMatchObject({
        statusCode: 400,
      });

      expect(mocks.save).not.toHaveBeenCalled();
    });

    it("should reject unsupported fields", async () => {
      await expect(
        createPricing({
          code: "test_pricing",
          unexpectedField: true,
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
      });

      expect(mocks.save).not.toHaveBeenCalled();
    });

    it("should convert duplicate code errors into a conflict error", async () => {
      mocks.save.mockRejectedValue({
        code: 11000,
        keyPattern: { code: 1 },
      });

      await expect(
        createPricing({
          code: "duplicate_pricing",
          name: "Duplicate",
          target: VALID_TARGET,
          type: "fixed",
          amount: 1000,
          currency: "USD",
        }),
      ).rejects.toMatchObject({
        statusCode: 409,
        code: "PRICING_CODE_CONFLICT",
      });
    });
  });

  describe("getPricingById", () => {
    it("should return a pricing record by ID", async () => {
      const pricing = createDocument();
      mocks.findById.mockResolvedValue(pricing);

      const result = await getPricingById(VALID_ID);

      expect(result).toBe(pricing);
      expect(mocks.findById).toHaveBeenCalledWith(VALID_ID);
    });

    it("should reject an invalid ID", async () => {
      await expect(getPricingById("invalid-id")).rejects.toMatchObject({
        statusCode: 400,
      });

      expect(mocks.findById).not.toHaveBeenCalled();
    });

    it("should reject when the pricing record does not exist", async () => {
      mocks.findById.mockResolvedValue(null);

      await expect(getPricingById(VALID_ID)).rejects.toMatchObject({
        statusCode: 404,
        code: "PRICING_NOT_FOUND",
      });
    });
  });

  describe("getPricingByCode", () => {
    it("should return a pricing record by code", async () => {
      const pricing = createDocument();
      mocks.findOne.mockResolvedValue(pricing);

      const result = await getPricingByCode("test_pricing");

      expect(result).toBe(pricing);
      expect(mocks.findOne).toHaveBeenCalledWith({
        code: "test_pricing",
      });
    });

    it("should reject when the pricing code does not exist", async () => {
      mocks.findOne.mockResolvedValue(null);

      await expect(
        getPricingByCode("missing_pricing"),
      ).rejects.toMatchObject({
        statusCode: 404,
        code: "PRICING_NOT_FOUND",
      });
    });
  });

  describe("listPricing", () => {
    it("should return pricing records", async () => {
      const pricingRecords = [
        createDocument(),
        createDocument({ code: "another_pricing" }),
      ];

      const query = createSortedQuery(pricingRecords);
      mocks.find.mockReturnValue(query);

      const result = await listPricing();

      expect(result).toEqual(pricingRecords);
      expect(mocks.find).toHaveBeenCalledWith({});
      expect(query.sort).toHaveBeenCalledWith({
        target: 1,
        code: 1,
      });
    });

    it("should apply supported filters", async () => {
      const query = createSortedQuery([]);
      mocks.find.mockReturnValue(query);

      await listPricing({
        target: VALID_TARGET,
        type: "fixed",
        currency: "USD",
        isActive: true,
      });

      expect(mocks.find).toHaveBeenCalledWith({
        target: VALID_TARGET,
        type: "fixed",
        currency: "USD",
        isActive: true,
      });
    });

    it("should reject unsupported filters", async () => {
      await expect(
        listPricing({
          unsupportedFilter: true,
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
      });

      expect(mocks.find).not.toHaveBeenCalled();
    });
  });

  describe("updatePricing", () => {
    it("should update an existing pricing record", async () => {
      const pricing = createDocument();
      mocks.findById.mockResolvedValue(pricing);

      const result = await updatePricing(VALID_ID, {
        name: "Updated Pricing",
        amount: 2000,
      });

      expect(pricing.set).toHaveBeenCalledWith({
        name: "Updated Pricing",
        amount: 2000,
      });

      expect(pricing.save).toHaveBeenCalledTimes(1);
      expect(result).toBe(pricing);
    });

    it("should reject attempts to update the immutable code", async () => {
      await expect(
        updatePricing(VALID_ID, {
          code: "new_code",
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
      });

      expect(mocks.findById).not.toHaveBeenCalled();
    });

    it("should reject when the pricing record does not exist", async () => {
      mocks.findById.mockResolvedValue(null);

      await expect(
        updatePricing(VALID_ID, {
          name: "Updated Pricing",
        }),
      ).rejects.toMatchObject({
        statusCode: 404,
        code: "PRICING_NOT_FOUND",
      });
    });
  });

  describe("setPricingActiveStatus", () => {
    it("should activate a pricing record", async () => {
      const pricing = createDocument({ isActive: false });
      mocks.findById.mockResolvedValue(pricing);

      const result = await setPricingActiveStatus(VALID_ID, true);

      expect(pricing.isActive).toBe(true);
      expect(pricing.save).toHaveBeenCalledTimes(1);
      expect(result).toBe(pricing);
    });

    it("should deactivate a pricing record", async () => {
      const pricing = createDocument({ isActive: true });
      mocks.findById.mockResolvedValue(pricing);

      const result = await setPricingActiveStatus(VALID_ID, false);

      expect(pricing.isActive).toBe(false);
      expect(pricing.save).toHaveBeenCalledTimes(1);
      expect(result).toBe(pricing);
    });

    it("should reject a non-boolean status", async () => {
      await expect(
        setPricingActiveStatus(VALID_ID, "true"),
      ).rejects.toMatchObject({
        statusCode: 400,
      });

      expect(mocks.findById).not.toHaveBeenCalled();
    });
  });

  describe("getActivePricingForTarget", () => {
    const date = new Date("2026-06-01T00:00:00.000Z");

    it("should return the matching active pricing record", async () => {
      const pricing = createDocument();
      const query = createSortedQuery([pricing]);

      mocks.find.mockReturnValue(query);

      const result = await getActivePricingForTarget(
        VALID_TARGET,
        { currency: "USD", at: date },
      );

      expect(result).toBe(pricing);

      expect(mocks.find).toHaveBeenCalledWith({
        target: VALID_TARGET,
        isActive: true,
        effectiveFrom: { $lte: date },
        $or: [
          { effectiveUntil: null },
          { effectiveUntil: { $gt: date } },
        ],
        currency: "USD",
      });
    });

    it("should reject when no active pricing exists", async () => {
      mocks.find.mockReturnValue(createSortedQuery([]));

      await expect(
        getActivePricingForTarget(VALID_TARGET, { at: date }),
      ).rejects.toMatchObject({
        statusCode: 404,
        code: "ACTIVE_PRICING_NOT_FOUND",
      });
    });

    it("should reject when multiple active pricing records match", async () => {
      const records = [
        createDocument(),
        createDocument({ code: "second_pricing" }),
      ];

      mocks.find.mockReturnValue(createSortedQuery(records));

      await expect(
        getActivePricingForTarget(VALID_TARGET, { at: date }),
      ).rejects.toMatchObject({
        statusCode: 409,
        code: "AMBIGUOUS_ACTIVE_PRICING",
      });
    });


it("should use the supplied transaction session", async () => {
  const pricing = createDocument();

  const session = {
    inTransaction: vi.fn(() => true),
  };

  const query = createSortedQuery([pricing]);

  mocks.find.mockReturnValue(query);

  const result = await getActivePricingForTarget(VALID_TARGET, {
    currency: "USD",
    at: date,
    session,
  });

  expect(result).toBe(pricing);

  expect(query.session).toHaveBeenCalledWith(session);

  expect(query.sort).toHaveBeenCalledWith({
    effectiveFrom: -1,
    createdAt: -1,
  });
});

it("should reject an invalid transaction session", async () => {
  await expect(
    getActivePricingForTarget(VALID_TARGET, {
      session: {},
    }),
  ).rejects.toMatchObject({
    statusCode: 400,
    code: "TRANSACTION_SESSION_REQUIRED",
  });

  expect(mocks.find).not.toHaveBeenCalled();
});

it("should reject an inactive transaction session", async () => {
  const session = {
    inTransaction: vi.fn(() => false),
  };

  await expect(
    getActivePricingForTarget(VALID_TARGET, {
      session,
    }),
  ).rejects.toMatchObject({
    statusCode: 409,
    code: "TRANSACTION_NOT_ACTIVE",
  });

  expect(mocks.find).not.toHaveBeenCalled();
});

  });
});
