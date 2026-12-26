
import dns from "node:dns";
import mongoose from "mongoose";
import { randomUUID } from "node:crypto";

import {
  afterAll,
  beforeAll,
  describe,
  expect,
  it,
} from "vitest";

import User from "../../models/personas/users/user/user.model.js";
import Wallet from "../../models/financial/wallet.model.js";
import Transaction from "../../models/financial/transaction.model.js";
import WalletTopUpRequest from "../../models/financial/walletTopUpRequest.model.js";

import StaffProfile from "../../models/personas/staff/staff.model.js";
import Permission from "../../models/personas/staff/permission.model.js";
import Role from "../../models/personas/staff/role.model.js";
import RoleAssignment from "../../models/personas/staff/roleAssignment.model.js";

import {
  TRANSACTION_SOURCES,
  TRANSACTION_TYPES,
} from "../../models/financial/financial.constants.js";

import {
  connectTestDatabase,
  disconnectTestDatabase,
} from "../../../tests/setup/testDatabase.js";

import {
  createWalletTopUpRequest,
  approveWalletTopUpRequest,
  rejectWalletTopUpRequest,
  cancelWalletTopUpRequest,
  getWalletTopUpRequestById,
} from "./walletTopUpRequest.service.js";

describe("Wallet Top-up Request Service — Database Integration", () => {
  const createdUserIds = [];
  const createdStaffIds = [];
  const createdRoleAssignmentIds = [];

  let permissionId;
  let roleId;
  let createdPermission = false;

  const uniqueValue = () => randomUUID().replaceAll("-", "");

  const createUser = async (displayName = "Top-up Integration User") => {
    const user = await User.create({
      display_name: `${displayName} ${uniqueValue().slice(0, 8)}`,
    });

    createdUserIds.push(user._id);

    return user;
  };

  const createReviewer = async () => {
    const user = await createUser("Top-up Reviewer");

    const staff = await StaffProfile.create({
      user_id: user._id,
      employee_code: `WT-${uniqueValue().slice(0, 12)}`,
      department: "finance",
      job_title: {
        ar: "مراجع مالي",
        en: "Financial Reviewer",
      },
      employment_type: "full_time",
      employment_status: "active",
      hired_at: new Date(),
    });

    createdStaffIds.push(staff._id);

    const assignment = await RoleAssignment.create({
      staff_id: staff._id,
      role_id: roleId,
    });

    createdRoleAssignmentIds.push(assignment._id);

    return {
      user,
      staff,
    };
  };

  const createRequest = async (userId, overrides = {}) => {
    return createWalletTopUpRequest({
      userId,
      amount: {
        amount: 5000,
        currency: "USD",
      },
      provider: "whish_money",
      providerReference: `WHISH-${uniqueValue()}`,
      idempotencyKey: uniqueValue(),
      ...overrides,
    });
  };

  beforeAll(async () => {
    dns.setServers(["1.1.1.1", "8.8.8.8"]);

    await connectTestDatabase();

    await User.init();
    await Wallet.init();
    await Transaction.init();
    await WalletTopUpRequest.init();

    await StaffProfile.init();
    await Permission.init();
    await Role.init();
    await RoleAssignment.init();

    // Reuse the existing system permission when available.
    let permission = await Permission.findOne({
      permission_key: "financial.wallet_top_up.review",
    });

    if (!permission) {
      permission = await Permission.create({
        permission_key: "financial.wallet_top_up.review",
        name: "Review Wallet Top-up Requests",
        description: "Allows reviewing wallet top-up requests.",
        module: "financial",
      });

      createdPermission = true;
    }

    if (!permission.is_active) {
      throw new Error(
        "The wallet top-up review permission is inactive in the test database.",
      );
    }

    permissionId = permission._id;

    const role = await Role.create({
      role_key: `wallet-top-up-reviewer-${uniqueValue().slice(0, 12)}`,
      name: "Wallet Top-up Integration Reviewer",
      description: "Integration test role.",
      permission_ids: [permissionId],
      is_system: false,
      is_active: true,
    });

    roleId = role._id;
  });

  afterAll(async () => {
    try {
      if (createdUserIds.length > 0) {
        const userFilter = {
          user: { $in: createdUserIds },
        };

        // Financial ledger entries are immutable.
        // Native collection cleanup is limited to our test records.
        await Transaction.collection.deleteMany(userFilter);

        await WalletTopUpRequest.collection.deleteMany(userFilter);

        await Wallet.collection.deleteMany(userFilter);

        await StaffProfile.collection.deleteMany({
          _id: { $in: createdStaffIds },
        });

        await User.deleteMany({
          _id: { $in: createdUserIds },
        });
      }

      if (createdRoleAssignmentIds.length > 0) {
        await RoleAssignment.collection.deleteMany({
          _id: { $in: createdRoleAssignmentIds },
        });
      }

      if (roleId) {
        await Role.collection.deleteOne({
          _id: roleId,
        });
      }

      if (createdPermission && permissionId) {
        await Permission.collection.deleteOne({
          _id: permissionId,
        });
      }
    } finally {
      await disconnectTestDatabase();
    }
  });

  // ---------------------------------------------------------------------------
  // Request Creation
  // ---------------------------------------------------------------------------

  describe("Request Creation", () => {
    it("creates and persists a pending top-up request", async () => {
      const user = await createUser();

      const result = await createRequest(user._id);

      const persistedRequest = await WalletTopUpRequest.findById(
        result.request._id,
      );

      expect(result.replayed).toBe(false);

      expect(persistedRequest).toMatchObject({
        user: user._id,
        provider: "whish_money",
        status: "pending",
        amount: {
          amount: 5000,
          currency: "USD",
        },
      });

      expect(
        await Wallet.countDocuments({
          user: user._id,
        }),
      ).toBe(0);

      expect(
        await Transaction.countDocuments({
          user: user._id,
        }),
      ).toBe(0);
    });

    it("returns the existing request when creation is retried", async () => {
      const user = await createUser();

      const options = {
        userId: user._id,
        amount: {
          amount: 7000,
          currency: "USD",
        },
        provider: "whish_money",
        providerReference: `WHISH-${uniqueValue()}`,
        idempotencyKey: uniqueValue(),
      };

      const firstResult = await createWalletTopUpRequest(options);
      const secondResult = await createWalletTopUpRequest(options);

      expect(firstResult.replayed).toBe(false);
      expect(secondResult.replayed).toBe(true);

      expect(secondResult.request._id.toString()).toBe(
        firstResult.request._id.toString(),
      );

      expect(
        await WalletTopUpRequest.countDocuments({
          user: user._id,
        }),
      ).toBe(1);
    });

    it("rejects reusing a provider transfer reference", async () => {
      const user = await createUser();

      const providerReference = `WHISH-${uniqueValue()}`;

      await createRequest(user._id, {
        providerReference,
      });

      await expect(
        createRequest(user._id, {
          providerReference,
        }),
      ).rejects.toMatchObject({
        statusCode: 409,
        code: "DUPLICATE_PROVIDER_REFERENCE",
      });

      expect(
        await WalletTopUpRequest.countDocuments({
          user: user._id,
        }),
      ).toBe(1);
    });
  });

  // ---------------------------------------------------------------------------
  // Request Approval
  // ---------------------------------------------------------------------------

  describe("Request Approval", () => {
    it("approves a request and credits the wallet with a ledger entry", async () => {
      const user = await createUser();
      const { staff } = await createReviewer();

      const { request } = await createRequest(user._id);

      const result = await approveWalletTopUpRequest({
        requestId: request._id,
        staffId: staff._id,
        reviewNote: "Whish Money transfer verified.",
      });

      const persistedRequest = await WalletTopUpRequest.findById(
        request._id,
      );

      const wallet = await Wallet.findOne({
        user: user._id,
        currency: "USD",
      });

      const transaction = await Transaction.findById(
        result.transaction._id,
      );

      expect(result.replayed).toBe(false);

      expect(persistedRequest.status).toBe("approved");

      expect(persistedRequest.reviewedBy.toString()).toBe(
        staff._id.toString(),
      );

      expect(persistedRequest.reviewedAt).toBeInstanceOf(Date);

      expect(persistedRequest.transaction.toString()).toBe(
        transaction._id.toString(),
      );

      expect(wallet.balance).toBe(5000);

      expect(transaction).toMatchObject({
        user: user._id,
        wallet: wallet._id,
        type: TRANSACTION_TYPES.CREDIT,
        source: TRANSACTION_SOURCES.WALLET_TOP_UP,
        status: "completed",
        amount: {
          amount: 5000,
          currency: "USD",
        },
        balanceBefore: {
          amount: 0,
          currency: "USD",
        },
        balanceAfter: {
          amount: 5000,
          currency: "USD",
        },
        createdBy: staff.user_id,
      });

      expect(transaction.referenceId.toString()).toBe(
        request._id.toString(),
      );

      expect(
        await Transaction.countDocuments({
          user: user._id,
          source: TRANSACTION_SOURCES.WALLET_TOP_UP,
          referenceId: request._id,
        }),
      ).toBe(1);
    });

    it("does not credit the wallet twice when approval is retried", async () => {
      const user = await createUser();
      const { staff } = await createReviewer();

      const { request } = await createRequest(user._id);

      const firstResult = await approveWalletTopUpRequest({
        requestId: request._id,
        staffId: staff._id,
      });

      const secondResult = await approveWalletTopUpRequest({
        requestId: request._id,
        staffId: staff._id,
      });

      const wallet = await Wallet.findOne({
        user: user._id,
        currency: "USD",
      });

      expect(firstResult.replayed).toBe(false);
      expect(secondResult.replayed).toBe(true);

      expect(wallet.balance).toBe(5000);

      expect(
        await Transaction.countDocuments({
          user: user._id,
          source: TRANSACTION_SOURCES.WALLET_TOP_UP,
          referenceId: request._id,
        }),
      ).toBe(1);
    });

    it("credits the wallet only once when the same request is approved concurrently", async () => {
      const user = await createUser();
      const { staff } = await createReviewer();

      const { request } = await createRequest(user._id);

      const results = await Promise.all([
        approveWalletTopUpRequest({
          requestId: request._id,
          staffId: staff._id,
        }),
        approveWalletTopUpRequest({
          requestId: request._id,
          staffId: staff._id,
        }),
      ]);

      const wallet = await Wallet.findOne({
        user: user._id,
        currency: "USD",
      });

      const persistedRequest = await WalletTopUpRequest.findById(request._id);

      const transactions = await Transaction.find({
        user: user._id,
        source: TRANSACTION_SOURCES.WALLET_TOP_UP,
        referenceId: request._id,
      });

      expect(results).toHaveLength(2);

      expect(results.map((result) => result.replayed).sort()).toEqual([
        false,
        true,
      ]);

      expect(persistedRequest.status).toBe("approved");

      expect(wallet.balance).toBe(5000);

      expect(transactions).toHaveLength(1);

      expect(transactions[0]._id.toString()).toBe(
        persistedRequest.transaction.toString(),
      );
    });

    it("does not approve a request without the required permission", async () => {
      const user = await createUser();
      const reviewerUser = await createUser("Unauthorized Reviewer");

      const staff = await StaffProfile.create({
        user_id: reviewerUser._id,
        employee_code: `WT-${uniqueValue().slice(0, 12)}`,
        department: "finance",
        job_title: {
          ar: "موظف مالي",
          en: "Finance Employee",
        },
        employment_type: "full_time",
        employment_status: "active",
        hired_at: new Date(),
      });

      createdStaffIds.push(staff._id);

      const { request } = await createRequest(user._id);

      await expect(
        approveWalletTopUpRequest({
          requestId: request._id,
          staffId: staff._id,
        }),
      ).rejects.toMatchObject({
        statusCode: 403,
        code: "WALLET_TOP_UP_REVIEW_FORBIDDEN",
      });

      expect(
        await Wallet.findOne({
          user: user._id,
          currency: "USD",
        }),
      ).toBeNull();

      expect(
        await Transaction.countDocuments({
          user: user._id,
        }),
      ).toBe(0);

      const persistedRequest = await WalletTopUpRequest.findById(
        request._id,
      );

      expect(persistedRequest.status).toBe("pending");
    });

    it("prevents a staff member from approving their own request", async () => {
      const { user, staff } = await createReviewer();

      const { request } = await createRequest(user._id);

      await expect(
        approveWalletTopUpRequest({
          requestId: request._id,
          staffId: staff._id,
        }),
      ).rejects.toMatchObject({
        statusCode: 403,
        code: "SELF_APPROVAL_FORBIDDEN",
      });

      expect(
        await Wallet.findOne({
          user: user._id,
          currency: "USD",
        }),
      ).toBeNull();

      expect(
        await Transaction.countDocuments({
          user: user._id,
        }),
      ).toBe(0);
    });

    it("rolls back the approval when wallet credit fails", async () => {
      const user = await createUser();
      const { staff } = await createReviewer();

      const { request } = await createRequest(user._id);

      const wallet = await Wallet.create({
        user: user._id,
        currency: "USD",
        balance: 2000,
        heldBalance: 0,
        status: "frozen",
      });

      await expect(
        approveWalletTopUpRequest({
          requestId: request._id,
          staffId: staff._id,
        }),
      ).rejects.toThrow();

      const persistedRequest = await WalletTopUpRequest.findById(request._id);

      const persistedWallet = await Wallet.findById(wallet._id);

      const transactions = await Transaction.find({
        user: user._id,
        source: TRANSACTION_SOURCES.WALLET_TOP_UP,
        referenceId: request._id,
      });

      expect(persistedRequest.status).toBe("pending");

      expect(persistedRequest.transaction).toBeNull();

      expect(persistedWallet.balance).toBe(2000);

      expect(persistedWallet.status).toBe("frozen");

      expect(transactions).toHaveLength(0);
    });
  });

  // ---------------------------------------------------------------------------
  // Request Rejection
  // ---------------------------------------------------------------------------

  describe("Request Rejection", () => {
    it("rejects a request without creating a wallet credit", async () => {
      const user = await createUser();
      const { staff } = await createReviewer();

      const { request } = await createRequest(user._id);

      await rejectWalletTopUpRequest({
        requestId: request._id,
        staffId: staff._id,
        rejectionReason: "The transfer could not be verified.",
        reviewNote: "Provider reference did not match.",
      });

      const persistedRequest = await WalletTopUpRequest.findById(
        request._id,
      );

      expect(persistedRequest.status).toBe("rejected");

      expect(persistedRequest.rejectionReason).toBe(
        "The transfer could not be verified.",
      );

      expect(persistedRequest.reviewedBy.toString()).toBe(
        staff._id.toString(),
      );

      expect(
        await Wallet.findOne({
          user: user._id,
          currency: "USD",
        }),
      ).toBeNull();

      expect(
        await Transaction.countDocuments({
          user: user._id,
        }),
      ).toBe(0);
    });
  });

  // ---------------------------------------------------------------------------
  // Request Cancellation
  // ---------------------------------------------------------------------------

  describe("Request Cancellation", () => {
    it("allows the owner to cancel a pending request", async () => {
      const user = await createUser();

      const { request } = await createRequest(user._id);

      const result = await cancelWalletTopUpRequest({
        requestId: request._id,
        userId: user._id,
      });

      expect(result.status).toBe("cancelled");

      expect(result.cancelledByUser.toString()).toBe(
        user._id.toString(),
      );

      expect(result.cancelledAt).toBeInstanceOf(Date);
    });

    it("does not allow another user to cancel the request", async () => {
      const owner = await createUser();
      const anotherUser = await createUser();

      const { request } = await createRequest(owner._id);

      await expect(
        cancelWalletTopUpRequest({
          requestId: request._id,
          userId: anotherUser._id,
        }),
      ).rejects.toMatchObject({
        statusCode: 404,
        code: "WALLET_TOP_UP_NOT_FOUND",
      });

      const persistedRequest = await WalletTopUpRequest.findById(
        request._id,
      );

      expect(persistedRequest.status).toBe("pending");
    });
  });

  // ---------------------------------------------------------------------------
  // Request Retrieval
  // ---------------------------------------------------------------------------

  describe("Request Retrieval", () => {
    it("returns a request belonging to its owner", async () => {
      const user = await createUser();

      const { request } = await createRequest(user._id);

      const result = await getWalletTopUpRequestById({
        requestId: request._id,
        userId: user._id,
      });

      expect(result._id.toString()).toBe(
        request._id.toString(),
      );
    });

    it("does not expose another user's request", async () => {
      const owner = await createUser();
      const anotherUser = await createUser();

      const { request } = await createRequest(owner._id);

      await expect(
        getWalletTopUpRequestById({
          requestId: request._id,
          userId: anotherUser._id,
        }),
      ).rejects.toMatchObject({
        statusCode: 404,
        code: "WALLET_TOP_UP_NOT_FOUND",
      });
    });
  });
});
