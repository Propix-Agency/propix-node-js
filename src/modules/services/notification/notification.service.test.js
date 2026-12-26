import { beforeEach, describe, expect, it, vi } from "vitest";

const { NotificationMock, UserSettingMock } = vi.hoisted(() => {
  const Notification = vi.fn();

  Notification.find = vi.fn();
  Notification.countDocuments = vi.fn();
  Notification.findOne = vi.fn();
  Notification.findOneAndUpdate = vi.fn();
  Notification.updateMany = vi.fn();

  return {
    NotificationMock: Notification,
    UserSettingMock: {
      findOne: vi.fn(),
    },
  };
});

vi.mock("../../models/notification/notification.model.js", () => ({
  default: NotificationMock,
}));

vi.mock("../../models/personas/users/user/user.setting.js", () => ({
  default: UserSettingMock,
}));

import {
  createNotification,
  getNotificationById,
  getUnreadNotificationCount,
  getUserNotifications,
  markAllNotificationsAsRead,
  markNotificationAsRead,
} from "./notification.service.js";

const USER_ID = "650000000000000000000001";
const ANOTHER_USER_ID = "650000000000000000000002";
const NOTIFICATION_ID = "650000000000000000000003";

const createNotificationDocument = (overrides = {}) => ({
  _id: NOTIFICATION_ID,
  user_id: USER_ID,
  type: "messages",
  title: "New Message",
  body: "You have received a new message.",
  is_read: false,
  read_at: null,
  save: vi.fn(async function () {
    return this;
  }),
  ...overrides,
});

const createQuery = (result) => {
  const query = {
    sort: vi.fn(),
    skip: vi.fn(),
    limit: vi.fn(),
  };

  query.sort.mockReturnValue(query);
  query.skip.mockReturnValue(query);
  query.limit.mockResolvedValue(result);

  return query;
};

const expectDomainError = async (promise, statusCode, code) => {
  await expect(promise).rejects.toMatchObject({
    statusCode,
    code,
  });
};

beforeEach(() => {
  vi.clearAllMocks();

  UserSettingMock.findOne.mockReturnValue({
    select: vi.fn().mockResolvedValue({
      notifications: {
        enabled: true,
        types: {
          messages: true,
          property_updates: true,
          service_updates: true,
          account_updates: true,
          promotions: false,
          social_updates: true,
          system_updates: true,
        },
      },
    }),
  });

  NotificationMock.mockImplementation(function (data) {
    Object.assign(this, data);
    this._id = NOTIFICATION_ID;

    this.is_read ??= false;
    this.read_at ??= null;

    this.save = vi.fn(async () => this);
  });
});

describe("Notification Service", () => {
  describe("createNotification", () => {
    const validInput = {
      userId: USER_ID,
      type: "messages",
      title: "New Message",
      body: "You have received a new message.",
    };

    it("should create a notification", async () => {
      const result = await createNotification(validInput);

      expect(result).toBeDefined();
      expect(result.user_id).toBe(USER_ID);
      expect(result.type).toBe("messages");
      expect(result.save).toHaveBeenCalledOnce();

      expect(UserSettingMock.findOne).toHaveBeenCalledWith({
        user_id: USER_ID,
      });
    });

    it("should propagate database errors when saving a notification", async () => {
      const databaseError = new Error("Database save failed.");

      NotificationMock.mockImplementationOnce(function (data) {
        Object.assign(this, data);

        this.save = vi.fn().mockRejectedValue(databaseError);
      });

      await expect(createNotification(validInput)).rejects.toBe(databaseError);
    });

    it("should include an optional entity reference", async () => {
      const entityId = "650000000000000000000004";

      const result = await createNotification({
        ...validInput,
        entityType: "Property",
        entityId,
      });

      expect(result.entity_type).toBe("Property");
      expect(result.entity_id).toBe(entityId);
    });

    it("should not create a notification when global notifications are disabled", async () => {
      UserSettingMock.findOne.mockReturnValue({
        select: vi.fn().mockResolvedValue({
          notifications: {
            enabled: false,
          },
        }),
      });

      const result = await createNotification(validInput);

      expect(result).toBeNull();
      expect(NotificationMock).not.toHaveBeenCalled();
    });

    it("should not create a disabled notification type", async () => {
      UserSettingMock.findOne.mockReturnValue({
        select: vi.fn().mockResolvedValue({
          notifications: {
            enabled: true,
            types: {
              promotions: false,
            },
          },
        }),
      });

      const result = await createNotification({
        ...validInput,
        type: "promotions",
      });

      expect(result).toBeNull();
      expect(NotificationMock).not.toHaveBeenCalled();
    });

    it("should create a notification when user settings do not exist", async () => {
      UserSettingMock.findOne.mockReturnValue({
        select: vi.fn().mockResolvedValue(null),
      });

      const result = await createNotification(validInput);

      expect(result).toBeDefined();
      expect(result.save).toHaveBeenCalledOnce();
    });

    it("should reject an invalid user ID", async () => {
      await expectDomainError(
        createNotification({
          ...validInput,
          userId: "invalid-id",
        }),
        400,
        "INVALID_REFERENCE",
      );

      expect(UserSettingMock.findOne).not.toHaveBeenCalled();
    });

    it("should propagate a settings query error", async () => {
      UserSettingMock.findOne.mockReturnValue({
        select: vi.fn().mockRejectedValue(new Error("Database query failed")),
      });

      await expect(createNotification(validInput)).rejects.toThrow(
        "Database query failed",
      );
    });
  });

  describe("getUserNotifications", () => {
    it("should return paginated notifications", async () => {
      const notifications = [createNotificationDocument()];

      const query = createQuery(notifications);

      NotificationMock.find.mockReturnValue(query);
      NotificationMock.countDocuments.mockResolvedValue(35);

      const result = await getUserNotifications({
        userId: USER_ID,
        page: 2,
        limit: 10,
      });

      expect(NotificationMock.find).toHaveBeenCalledWith({
        user_id: USER_ID,
      });

      expect(query.sort).toHaveBeenCalledWith({
        createdAt: -1,
        _id: -1,
      });

      expect(query.skip).toHaveBeenCalledWith(10);
      expect(query.limit).toHaveBeenCalledWith(10);

      expect(result.notifications).toEqual(notifications);

      expect(result.pagination).toEqual({
        page: 2,
        limit: 10,
        total: 35,
        totalPages: 4,
        hasNextPage: true,
        hasPreviousPage: true,
      });
    });

it("should propagate database errors when retrieving notifications", async () => {
  const databaseError = new Error("Database query failed.");
  const query = createQuery([]);

  NotificationMock.find.mockReturnValue(query);
  NotificationMock.countDocuments.mockResolvedValue(0);
  query.limit.mockRejectedValueOnce(databaseError);

  await expect(
    getUserNotifications({
      userId: USER_ID,
    }),
  ).rejects.toBe(databaseError);
});

    it("should propagate database errors when counting notifications", async () => {
      const databaseError = new Error("Database count failed.");

      NotificationMock.find.mockReturnValue(createQuery([]));
      NotificationMock.countDocuments.mockRejectedValueOnce(databaseError);

      await expect(
        getUserNotifications({
          userId: USER_ID,
        }),
      ).rejects.toBe(databaseError);
    });

    it("should use default pagination values", async () => {
      const query = createQuery([]);

      NotificationMock.find.mockReturnValue(query);
      NotificationMock.countDocuments.mockResolvedValue(0);

      const result = await getUserNotifications({
        userId: USER_ID,
      });

      expect(query.skip).toHaveBeenCalledWith(0);
      expect(query.limit).toHaveBeenCalledWith(20);

      expect(result.pagination).toMatchObject({
        page: 1,
        limit: 20,
        total: 0,
        totalPages: 0,
      });
    });

    it("should filter notifications by read status", async () => {
      const query = createQuery([]);

      NotificationMock.find.mockReturnValue(query);
      NotificationMock.countDocuments.mockResolvedValue(0);

      await getUserNotifications({
        userId: USER_ID,
        isRead: false,
      });

      expect(NotificationMock.find).toHaveBeenCalledWith({
        user_id: USER_ID,
        is_read: false,
      });
    });

    it("should reject an invalid read status", async () => {
      await expectDomainError(
        getUserNotifications({
          userId: USER_ID,
          isRead: "false",
        }),
        400,
        "INVALID_READ_STATUS",
      );

      expect(NotificationMock.find).not.toHaveBeenCalled();
    });

    it.each([0, -1, 1.5, Infinity, -Infinity, NaN, "invalid"])(
      "should reject invalid page value: %s",
      async (page) => {
        await expectDomainError(
          getUserNotifications({
            userId: USER_ID,
            page,
          }),
          400,
          "INVALID_PAGE",
        );
      },
    );

    it.each([0, -1, 101, 1.5, Infinity, -Infinity, NaN, "invalid"])(
      "should reject invalid limit value: %s",
      async (limit) => {
        await expectDomainError(
          getUserNotifications({
            userId: USER_ID,
            limit,
          }),
          400,
          "INVALID_LIMIT",
        );
      },
    );

    it("should reject an invalid user ID", async () => {
      await expectDomainError(
        getUserNotifications({
          userId: "invalid-id",
        }),
        400,
        "INVALID_REFERENCE",
      );
    });
  });

  describe("getNotificationById", () => {
    it("should retrieve a notification belonging to the user", async () => {
      const notification = createNotificationDocument();

      NotificationMock.findOne.mockResolvedValue(notification);

      const result = await getNotificationById(USER_ID, NOTIFICATION_ID);

      expect(NotificationMock.findOne).toHaveBeenCalledWith({
        _id: NOTIFICATION_ID,
        user_id: USER_ID,
      });

      expect(result).toBe(notification);
    });

    it("should propagate database errors when retrieving a notification", async () => {
      const databaseError = new Error("Database query failed.");

      NotificationMock.findOne.mockRejectedValueOnce(databaseError);

      await expect(getNotificationById(USER_ID, NOTIFICATION_ID)).rejects.toBe(
        databaseError,
      );
    });

    it("should reject when the notification does not belong to the user", async () => {
      NotificationMock.findOne.mockResolvedValue(null);

      await expectDomainError(
        getNotificationById(ANOTHER_USER_ID, NOTIFICATION_ID),
        404,
        "NOT_FOUND",
      );
    });

    it("should reject an invalid notification ID", async () => {
      await expectDomainError(
        getNotificationById(USER_ID, "invalid-id"),
        400,
        "INVALID_REFERENCE",
      );

      expect(NotificationMock.findOne).not.toHaveBeenCalled();
    });
  });

  describe("markNotificationAsRead", () => {
    it("should mark an unread notification as read", async () => {
      const notification = createNotificationDocument({
        is_read: true,
        read_at: new Date(),
      });

      NotificationMock.findOneAndUpdate.mockResolvedValue(notification);

      const result = await markNotificationAsRead(USER_ID, NOTIFICATION_ID);

      expect(NotificationMock.findOneAndUpdate).toHaveBeenCalledTimes(1);

      const [filter, update, options] =
        NotificationMock.findOneAndUpdate.mock.calls[0];

      expect(filter).toEqual({
        _id: NOTIFICATION_ID,
        user_id: USER_ID,
        is_read: false,
      });

      expect(update.$set.is_read).toBe(true);
      expect(update.$set.read_at).toBeInstanceOf(Date);

      expect(options).toEqual({
        returnDocument: "after",
        runValidators: true,
      });

      expect(result).toBe(notification);
    });

    it("should propagate database errors when marking a notification as read", async () => {
      const databaseError = new Error("Database update failed.");

      NotificationMock.findOneAndUpdate.mockRejectedValueOnce(databaseError);

      await expect(
        markNotificationAsRead(USER_ID, NOTIFICATION_ID),
      ).rejects.toBe(databaseError);
    });

    it("should return an already-read notification without updating it again", async () => {
      const notification = createNotificationDocument({
        is_read: true,
        read_at: new Date(),
      });

      NotificationMock.findOneAndUpdate.mockResolvedValue(null);
      NotificationMock.findOne.mockResolvedValue(notification);

      const result = await markNotificationAsRead(USER_ID, NOTIFICATION_ID);

      expect(result).toBe(notification);
      expect(NotificationMock.findOne).toHaveBeenCalledWith({
        _id: NOTIFICATION_ID,
        user_id: USER_ID,
      });
    });

    it("should reject when the notification does not exist for the user", async () => {
      NotificationMock.findOneAndUpdate.mockResolvedValue(null);
      NotificationMock.findOne.mockResolvedValue(null);

      await expectDomainError(
        markNotificationAsRead(ANOTHER_USER_ID, NOTIFICATION_ID),
        404,
        "NOT_FOUND",
      );
    });
  });

  describe("markAllNotificationsAsRead", () => {
    it("should mark all unread notifications as read", async () => {
      NotificationMock.updateMany.mockResolvedValue({
        acknowledged: true,
        matchedCount: 3,
        modifiedCount: 3,
      });

      const result = await markAllNotificationsAsRead(USER_ID);

      expect(NotificationMock.updateMany).toHaveBeenCalledWith(
        {
          user_id: USER_ID,
          is_read: false,
        },
        {
          $set: {
            is_read: true,
            read_at: expect.any(Date),
          },
        },
        {
          runValidators: true,
        },
      );

      expect(result).toBe(3);
    });

    it("should propagate database errors when marking all notifications as read", async () => {
      const databaseError = new Error("Database update failed.");

      NotificationMock.updateMany.mockRejectedValueOnce(databaseError);

      await expect(markAllNotificationsAsRead(USER_ID)).rejects.toBe(
        databaseError,
      );
    });

    it("should return zero when there are no unread notifications", async () => {
      NotificationMock.updateMany.mockResolvedValue({
        acknowledged: true,
        matchedCount: 0,
        modifiedCount: 0,
      });

      const result = await markAllNotificationsAsRead(USER_ID);

      expect(result).toBe(0);
    });

    it("should reject an invalid user ID", async () => {
      await expectDomainError(
        markAllNotificationsAsRead("invalid-id"),
        400,
        "INVALID_REFERENCE",
      );

      expect(NotificationMock.updateMany).not.toHaveBeenCalled();
    });
  });

  describe("getUnreadNotificationCount", () => {
    it("should return the unread notification count", async () => {
      NotificationMock.countDocuments.mockResolvedValue(5);

      const result = await getUnreadNotificationCount(USER_ID);

      expect(NotificationMock.countDocuments).toHaveBeenCalledWith({
        user_id: USER_ID,
        is_read: false,
      });

      expect(result).toBe(5);
    });

    it("should propagate database errors when counting unread notifications", async () => {
      const databaseError = new Error("Database count failed.");

      NotificationMock.countDocuments.mockRejectedValueOnce(databaseError);

      await expect(getUnreadNotificationCount(USER_ID)).rejects.toBe(
        databaseError,
      );
    });

    it("should return zero when no unread notifications exist", async () => {
      NotificationMock.countDocuments.mockResolvedValue(0);

      const result = await getUnreadNotificationCount(USER_ID);

      expect(result).toBe(0);
    });

    it("should reject an invalid user ID", async () => {
      await expectDomainError(
        getUnreadNotificationCount("invalid-id"),
        400,
        "INVALID_REFERENCE",
      );

      expect(NotificationMock.countDocuments).not.toHaveBeenCalled();
    });
  });
});
