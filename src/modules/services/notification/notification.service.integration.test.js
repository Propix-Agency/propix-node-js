
import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import dns from "node:dns";
import {
  afterAll,
  beforeAll,
  describe,
  expect,
  it,
} from "vitest";

import Notification from "../../models/notification/notification.model.js";
import UserSetting from "../../models/personas/users/user/user.setting.js";

import {
  createNotification,
  getUserNotifications,
  getNotificationById,
  markNotificationAsRead,
  markAllNotificationsAsRead,
  getUnreadNotificationCount,
} from "./notification.service.js";

const MONGODB_TEST_URI = process.env.MONGODB_TEST_URI;

const describeIntegration = describe.skipIf(!MONGODB_TEST_URI);

describeIntegration("Notification Service Integration", () => {
  const suffix = randomUUID();

  let isConnected = false;

  const userIds = {
    normal: new mongoose.Types.ObjectId(),
    disabled: new mongoose.Types.ObjectId(),
    promotionsDisabled: new mongoose.Types.ObjectId(),
    withoutSettings: new mongoose.Types.ObjectId(),
    anotherUser: new mongoose.Types.ObjectId(),
  };

  beforeAll(async () => {
    const dnsServers = process.env.MONGODB_DNS_SERVERS
      ?.split(",")
      .map((server) => server.trim())
      .filter(Boolean);

    if (dnsServers?.length) {
      dns.setServers(dnsServers);
    }

    if (
      typeof MONGODB_TEST_URI !== "string" ||
      !/^mongodb(\+srv)?:\/\//.test(MONGODB_TEST_URI)
    ) {
      throw new Error(
        "Invalid MONGODB_TEST_URI. " +
          "It must start with mongodb:// or mongodb+srv://",
      );
    }

    await mongoose.connect(MONGODB_TEST_URI, {
      serverSelectionTimeoutMS: 10000,
      connectTimeoutMS: 10000,
    });

    isConnected = true;

    await Promise.all([
      Notification.init(),
      UserSetting.init(),
    ]);

    await UserSetting.create([
      {
        user_id: userIds.disabled,
        notifications: {
          enabled: false,
        },
      },
      {
        user_id: userIds.promotionsDisabled,
        notifications: {
          enabled: true,
          types: {
            promotions: false,
          },
        },
      },
    ]);
  }, 30000);

  afterAll(async () => {
    if (!isConnected) {
      return;
    }

    try {
      await Promise.all([
        Notification.deleteMany({
          user_id: {
            $in: Object.values(userIds),
          },
        }),

        UserSetting.deleteMany({
          user_id: {
            $in: Object.values(userIds),
          },
        }),
      ]);
    } finally {
      await mongoose.disconnect();
      isConnected = false;
    }
  }, 30000);

  describe("createNotification", () => {
    it("should save a notification in MongoDB", async () => {
      const notification = await createNotification({
        userId: userIds.normal,
        type: "messages",
        title: `Message-${suffix}`,
        body: "You have received a new message.",
      });

      expect(notification).toBeDefined();
      expect(notification._id).toBeDefined();

      const savedNotification = await Notification.findById(
        notification._id,
      );

      expect(savedNotification).not.toBeNull();
      expect(savedNotification.user_id.toString()).toBe(
        userIds.normal.toString(),
      );
    });

    it("should not save a notification when global notifications are disabled", async () => {
      const result = await createNotification({
        userId: userIds.disabled,
        type: "messages",
        title: "Disabled Notification",
        body: "This notification should not be saved.",
      });

      expect(result).toBeNull();

      const count = await Notification.countDocuments({
        user_id: userIds.disabled,
      });

      expect(count).toBe(0);
    });

    it("should not save a disabled notification type", async () => {
      const result = await createNotification({
        userId: userIds.promotionsDisabled,
        type: "promotions",
        title: "Promotion",
        body: "This promotion should not be saved.",
      });

      expect(result).toBeNull();

      const count = await Notification.countDocuments({
        user_id: userIds.promotionsDisabled,
      });

      expect(count).toBe(0);
    });

    it("should use default preferences when settings do not exist", async () => {
      const notification = await createNotification({
        userId: userIds.withoutSettings,
        type: "messages",
        title: "Default Preferences",
        body: "Default preferences should allow this notification.",
      });

      expect(notification).toBeDefined();

      const savedNotification = await Notification.findById(
        notification._id,
      );

      expect(savedNotification).not.toBeNull();
    });
  });

  describe("getUserNotifications", () => {
    it("should retrieve paginated notifications from MongoDB", async () => {
      await Notification.create([
        {
          user_id: userIds.normal,
          type: "messages",
          title: "Pagination A",
          body: "First notification.",
        },
        {
          user_id: userIds.normal,
          type: "messages",
          title: "Pagination B",
          body: "Second notification.",
        },
        {
          user_id: userIds.normal,
          type: "messages",
          title: "Pagination C",
          body: "Third notification.",
        },
      ]);

      const result = await getUserNotifications({
        userId: userIds.normal,
        page: 1,
        limit: 2,
      });

      expect(result.notifications).toHaveLength(2);

      expect(result.pagination).toMatchObject({
        page: 1,
        limit: 2,
        total: 4,
        totalPages: 2,
        hasNextPage: true,
        hasPreviousPage: false,
      });

      const secondPage = await getUserNotifications({
        userId: userIds.normal,
        page: 2,
        limit: 2,
      });

      expect(secondPage.notifications).toHaveLength(2);
      expect(secondPage.pagination.hasNextPage).toBe(false);
      expect(secondPage.pagination.hasPreviousPage).toBe(true);
    });

    it("should not return another user's notifications", async () => {
      await Notification.create({
        user_id: userIds.anotherUser,
        type: "messages",
        title: "Private Notification",
        body: "This belongs to another user.",
      });

      const result = await getUserNotifications({
        userId: userIds.normal,
      });

      expect(
        result.notifications.every(
          (notification) =>
            notification.user_id.toString() ===
            userIds.normal.toString(),
        ),
      ).toBe(true);
    });
  });

  describe("getNotificationById", () => {
    it("should retrieve a notification owned by the user", async () => {
      const created = await Notification.create({
        user_id: userIds.normal,
        type: "messages",
        title: "Find Notification",
        body: "Find this notification.",
      });

      const result = await getNotificationById(
        userIds.normal,
        created._id,
      );

      expect(result._id.toString()).toBe(created._id.toString());
    });

    it("should not retrieve another user's notification", async () => {
      const created = await Notification.create({
        user_id: userIds.anotherUser,
        type: "messages",
        title: "Private Notification",
        body: "This notification is private.",
      });

      await expect(
        getNotificationById(userIds.normal, created._id),
      ).rejects.toMatchObject({
        statusCode: 404,
        code: "NOT_FOUND",
      });
    });
  });

  describe("markNotificationAsRead", () => {
    it("should persist the read status and read_at", async () => {
      const created = await Notification.create({
        user_id: userIds.normal,
        type: "messages",
        title: "Read Notification",
        body: "Mark this notification as read.",
      });

      const result = await markNotificationAsRead(
        userIds.normal,
        created._id,
      );

      expect(result.is_read).toBe(true);
      expect(result.read_at).toBeInstanceOf(Date);

      const saved = await Notification.findById(created._id);

      expect(saved.is_read).toBe(true);
      expect(saved.read_at).toBeInstanceOf(Date);
    });

    it("should preserve read_at when marking an already-read notification", async () => {
      const created = await Notification.create({
        user_id: userIds.normal,
        type: "messages",
        title: "Already Read",
        body: "This notification is already read.",
        is_read: true,
        read_at: new Date("2026-01-01T10:00:00.000Z"),
      });

      const originalReadAt = created.read_at.getTime();

      const result = await markNotificationAsRead(
        userIds.normal,
        created._id,
      );

      expect(result.is_read).toBe(true);
      expect(result.read_at.getTime()).toBe(originalReadAt);
    });
  });

  describe("markAllNotificationsAsRead", () => {
    it("should mark all unread notifications as read in MongoDB", async () => {
      await Notification.create([
        {
          user_id: userIds.normal,
          type: "messages",
          title: "Unread A",
          body: "First unread notification.",
        },
        {
          user_id: userIds.normal,
          type: "messages",
          title: "Unread B",
          body: "Second unread notification.",
        },
      ]);

      const modifiedCount = await markAllNotificationsAsRead(
        userIds.normal,
      );

      expect(modifiedCount).toBeGreaterThanOrEqual(2);

      const remainingUnread = await Notification.countDocuments({
        user_id: userIds.normal,
        is_read: false,
      });

      expect(remainingUnread).toBe(0);

      const readNotifications = await Notification.find({
        user_id: userIds.normal,
        is_read: true,
      });

      expect(
        readNotifications.every(
          (notification) => notification.read_at instanceof Date,
        ),
      ).toBe(true);
    });
  });

  describe("getUnreadNotificationCount", () => {
it("should return the actual unread notification count", async () => {
  const countUserId = new mongoose.Types.ObjectId();

  await Notification.create([
    {
      user_id: countUserId,
      type: "messages",
      title: "Count A",
      body: "Unread notification.",
    },
    {
      user_id: countUserId,
      type: "messages",
      title: "Count B",
      body: "Another unread notification.",
    },
  ]);

  const count = await getUnreadNotificationCount(countUserId);

  expect(count).toBe(2);
});
  });
}, 30000);
