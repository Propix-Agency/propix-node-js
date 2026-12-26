
import { describe, expect, it } from "vitest";

import mongoose from "mongoose";

import {
  POINTS_TRANSACTION_TYPES,
} from "./financial.constants.js";

import Points from "./points.model.js";

const createValidPointsEntry = (overrides = {}) => ({
  user: new mongoose.Types.ObjectId(),

  type: Object.values(POINTS_TRANSACTION_TYPES)[0],

  points: 100,

  balanceAfter: 500,

  source: "  PROPERTY_PURCHASE  ",

  idempotencyKey: "points-test-001",

  ...overrides,
});

const expectInvalid = async (document, path) => {
  try {
    await document.validate();

    throw new Error("Expected document validation to fail.");
  } catch (error) {
    expect(error).toBeInstanceOf(
      mongoose.Error.ValidationError,
    );

    if (path) {
      expect(error.errors[path]).toBeDefined();
    }
  }
};

describe("Points model", () => {
  it("accepts a valid points entry", async () => {
    const entry = new Points(
      createValidPointsEntry(),
    );

    await expect(
      entry.validate(),
    ).resolves.toBeUndefined();
  });

  it("requires a user", async () => {
    const entry = new Points(
      createValidPointsEntry({ user: undefined }),
    );

    await expectInvalid(entry, "user");
  });

  it("requires a transaction type", async () => {
    const entry = new Points(
      createValidPointsEntry({ type: undefined }),
    );

    await expectInvalid(entry, "type");
  });

  it("rejects an unsupported transaction type", async () => {
    const entry = new Points(
      createValidPointsEntry({
        type: "unsupported-type",
      }),
    );

    await expectInvalid(entry, "type");
  });

  it("requires points", async () => {
    const entry = new Points(
      createValidPointsEntry({ points: undefined }),
    );

    await expectInvalid(entry, "points");
  });

  it("rejects zero points", async () => {
    const entry = new Points(
      createValidPointsEntry({ points: 0 }),
    );

    await expectInvalid(entry, "points");
  });

  it("rejects negative points", async () => {
    const entry = new Points(
      createValidPointsEntry({ points: -10 }),
    );

    await expectInvalid(entry, "points");
  });

  it("rejects fractional points", async () => {
    const entry = new Points(
      createValidPointsEntry({ points: 10.5 }),
    );

    await expectInvalid(entry, "points");
  });

  it("rejects points outside the safe integer range", async () => {
    const entry = new Points(
      createValidPointsEntry({
        points: Number.MAX_SAFE_INTEGER + 1,
      }),
    );

    await expectInvalid(entry, "points");
  });

  it("accepts the maximum safe integer as points", async () => {
    const entry = new Points(
      createValidPointsEntry({
        points: Number.MAX_SAFE_INTEGER,
      }),
    );

    await expect(
      entry.validate(),
    ).resolves.toBeUndefined();
  });

  it("requires balanceAfter", async () => {
    const entry = new Points(
      createValidPointsEntry({
        balanceAfter: undefined,
      }),
    );

    await expectInvalid(entry, "balanceAfter");
  });

  it("accepts a zero balance", async () => {
    const entry = new Points(
      createValidPointsEntry({
        balanceAfter: 0,
      }),
    );

    await expect(
      entry.validate(),
    ).resolves.toBeUndefined();
  });

  it("rejects a negative balance", async () => {
    const entry = new Points(
      createValidPointsEntry({
        balanceAfter: -1,
      }),
    );

    await expectInvalid(entry, "balanceAfter");
  });

  it("rejects a fractional balance", async () => {
    const entry = new Points(
      createValidPointsEntry({
        balanceAfter: 10.5,
      }),
    );

    await expectInvalid(entry, "balanceAfter");
  });

  it("rejects a balance outside the safe integer range", async () => {
    const entry = new Points(
      createValidPointsEntry({
        balanceAfter: Number.MAX_SAFE_INTEGER + 1,
      }),
    );

    await expectInvalid(entry, "balanceAfter");
  });

  it("accepts the maximum safe integer as balance", async () => {
    const entry = new Points(
      createValidPointsEntry({
        balanceAfter: Number.MAX_SAFE_INTEGER,
      }),
    );

    await expect(
      entry.validate(),
    ).resolves.toBeUndefined();
  });

  it("requires a source", async () => {
    const entry = new Points(
      createValidPointsEntry({
        source: undefined,
      }),
    );

    await expectInvalid(entry, "source");
  });

  it("normalizes the source", async () => {
    const entry = new Points(
      createValidPointsEntry({
        source: "  PROPERTY_PURCHASE  ",
      }),
    );

    expect(entry.source).toBe("property_purchase");

    await expect(
      entry.validate(),
    ).resolves.toBeUndefined();
  });

  it("rejects an excessively long source", async () => {
    const entry = new Points(
      createValidPointsEntry({
        source: "A".repeat(81),
      }),
    );

    await expectInvalid(entry, "source");
  });

  it("requires an idempotency key", async () => {
    const entry = new Points(
      createValidPointsEntry({
        idempotencyKey: undefined,
      }),
    );

    await expectInvalid(entry, "idempotencyKey");
  });

  it("normalizes the idempotency key", async () => {
    const entry = new Points(
      createValidPointsEntry({
        idempotencyKey: "  points-test-002  ",
      }),
    );

    expect(entry.idempotencyKey).toBe(
      "points-test-002",
    );

    await expect(
      entry.validate(),
    ).resolves.toBeUndefined();
  });

  it("rejects an excessively long idempotency key", async () => {
    const entry = new Points(
      createValidPointsEntry({
        idempotencyKey: "A".repeat(151),
      }),
    );

    await expectInvalid(entry, "idempotencyKey");
  });

  it("defaults optional fields to null", () => {
    const entry = new Points(
      createValidPointsEntry(),
    );

    expect(entry.referenceId).toBeNull();
    expect(entry.description).toBeNull();
    expect(entry.expiresAt).toBeNull();
    expect(entry.reversedEntry).toBeNull();
    expect(entry.createdBy).toBeNull();
  });

  it("accepts optional references", async () => {
    const entry = new Points(
      createValidPointsEntry({
        referenceId: new mongoose.Types.ObjectId(),
        createdBy: new mongoose.Types.ObjectId(),
        expiresAt: new Date(),
        description: "Reward points",
      }),
    );

    await expect(
      entry.validate(),
    ).resolves.toBeUndefined();
  });

  it("rejects an excessively long description", async () => {
    const entry = new Points(
      createValidPointsEntry({
        description: "A".repeat(501),
      }),
    );

    await expectInvalid(entry, "description");
  });

  it("requires an original entry reference for reversals", async () => {
    const entry = new Points(
      createValidPointsEntry({
        type: POINTS_TRANSACTION_TYPES.REVERSAL,
      }),
    );

    await expectInvalid(entry, "reversedEntry");
  });

  it("accepts a reversal with an original entry reference", async () => {
    const entry = new Points(
      createValidPointsEntry({
        type: POINTS_TRANSACTION_TYPES.REVERSAL,
        reversedEntry: new mongoose.Types.ObjectId(),
      }),
    );

    await expect(
      entry.validate(),
    ).resolves.toBeUndefined();
  });

  it("rejects unknown fields", () => {
    expect(() => {
      new Points({
        ...createValidPointsEntry(),
        unknownField: "not-allowed",
      });
    }).toThrow(mongoose.Error.StrictModeError);
  });

  it("does not allow modification of an existing entry", async () => {
    const entry = new Points(
      createValidPointsEntry(),
    );

    entry.isNew = false;

    await expect(
      entry.save(),
    ).rejects.toThrow(
      "Points ledger entries cannot be modified.",
    );
  });

  it("rejects updateOne operations", async () => {
    await expect(
      Points.updateOne(
        { _id: new mongoose.Types.ObjectId() },
        { $set: { description: "Modified" } },
      ),
    ).rejects.toThrow(
      "Points ledger entries cannot be updated or deleted.",
    );
  });

  it("rejects updateMany operations", async () => {
    await expect(
      Points.updateMany(
        {},
        { $set: { description: "Modified" } },
      ),
    ).rejects.toThrow(
      "Points ledger entries cannot be updated or deleted.",
    );
  });

  it("rejects findOneAndUpdate operations", async () => {
    await expect(
      Points.findOneAndUpdate(
        { _id: new mongoose.Types.ObjectId() },
        { $set: { description: "Modified" } },
      ),
    ).rejects.toThrow(
      "Points ledger entries cannot be updated or deleted.",
    );
  });

  it("rejects replaceOne operations", async () => {
    await expect(
      Points.replaceOne(
        { _id: new mongoose.Types.ObjectId() },
        createValidPointsEntry(),
      ),
    ).rejects.toThrow(
      "Points ledger entries cannot be updated or deleted.",
    );
  });

  it("rejects findOneAndReplace operations", async () => {
    await expect(
      Points.findOneAndReplace(
        { _id: new mongoose.Types.ObjectId() },
        createValidPointsEntry(),
      ),
    ).rejects.toThrow(
      "Points ledger entries cannot be updated or deleted.",
    );
  });

  it("rejects deleteOne operations", async () => {
    await expect(
      Points.deleteOne({
        _id: new mongoose.Types.ObjectId(),
      }),
    ).rejects.toThrow(
      "Points ledger entries cannot be updated or deleted.",
    );
  });

  it("rejects deleteMany operations", async () => {
    await expect(
      Points.deleteMany({}),
    ).rejects.toThrow(
      "Points ledger entries cannot be updated or deleted.",
    );
  });

  it("rejects findOneAndDelete operations", async () => {
    await expect(
      Points.findOneAndDelete({
        _id: new mongoose.Types.ObjectId(),
      }),
    ).rejects.toThrow(
      "Points ledger entries cannot be updated or deleted.",
    );
  });

  it("disables the Mongoose version key", () => {
    expect(Points.schema.options.versionKey).toBe(false);
    expect(Points.schema.path("__v")).toBeUndefined();
  });

  it("defines a unique index for the idempotency key", () => {
    const index = Points.schema.indexes().find(
      ([fields]) =>
        fields.idempotencyKey === 1,
    );

    expect(index).toBeDefined();
    expect(index[1].unique).toBe(true);
  });

  it("defines the user history index", () => {
    const index = Points.schema.indexes().find(
      ([fields]) =>
        fields.user === 1 &&
        fields.createdAt === -1,
    );

    expect(index).toBeDefined();
  });

  it("defines the expiration index", () => {
    const index = Points.schema.indexes().find(
      ([fields]) =>
        fields.user === 1 &&
        fields.expiresAt === 1,
    );

    expect(index).toBeDefined();
  });

  it("defines the source reference index", () => {
    const index = Points.schema.indexes().find(
      ([fields]) =>
        fields.source === 1 &&
        fields.referenceId === 1,
    );

    expect(index).toBeDefined();
  });

  it("defines the reversal reference index", () => {
    const index = Points.schema.indexes().find(
      ([fields]) =>
        fields.reversedEntry === 1,
    );

    expect(index).toBeDefined();
  });
});
