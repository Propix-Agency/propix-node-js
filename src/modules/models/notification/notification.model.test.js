
import mongoose from "mongoose";
import { describe, it, expect } from "vitest";

import Notification, {
  NOTIFICATION_TYPES,
  NOTIFICATION_ENTITY_TYPES,
} from "./notification.model.js";

describe("Notification Model", () => {
  const createValidNotification = (overrides = {}) => ({
    user_id: new mongoose.Types.ObjectId(),
    type: "messages",
    title: "New Message",
    body: "You have received a new message.",
    ...overrides,
  });

  describe("Schema Validation", () => {
    it("should create a valid notification", async () => {
      const notification = new Notification(
        createValidNotification()
      );

      await expect(
        notification.validate()
      ).resolves.toBeUndefined();
    });

    it("should require user_id", async () => {
      const notification = new Notification({
        type: "messages",
        title: "New Message",
        body: "You have received a new message.",
      });

      await expect(notification.validate()).rejects.toMatchObject({
        errors: { user_id: expect.anything() },
      });
    });

    it("should require type", async () => {
      const notification = new Notification({
        user_id: new mongoose.Types.ObjectId(),
        title: "New Message",
        body: "You have received a new message.",
      });

      await expect(notification.validate()).rejects.toMatchObject({
        errors: { type: expect.anything() },
      });
    });

    it("should require title", async () => {
      const notification = new Notification({
        user_id: new mongoose.Types.ObjectId(),
        type: "messages",
        body: "You have received a new message.",
      });

      await expect(notification.validate()).rejects.toMatchObject({
        errors: { title: expect.anything() },
      });
    });

    it("should require body", async () => {
      const notification = new Notification({
        user_id: new mongoose.Types.ObjectId(),
        type: "messages",
        title: "New Message",
      });

      await expect(notification.validate()).rejects.toMatchObject({
        errors: { body: expect.anything() },
      });
    });

    it("should reject an invalid user_id", async () => {
      const notification = new Notification(
        createValidNotification({ user_id: "invalid-id" })
      );

      await expect(notification.validate()).rejects.toMatchObject({
        errors: { user_id: expect.anything() },
      });
    });

    it.each(NOTIFICATION_TYPES)(
      "should accept %s as a notification type",
      async (type) => {
        const notification = new Notification(
          createValidNotification({ type })
        );

        await expect(
          notification.validate()
        ).resolves.toBeUndefined();
      }
    );

    it("should reject an unsupported notification type", async () => {
      const notification = new Notification(
        createValidNotification({ type: "unsupported_type" })
      );

      await expect(notification.validate()).rejects.toMatchObject({
        errors: { type: expect.anything() },
      });
    });

    it("should accept a valid entity reference", async () => {
      const notification = new Notification(
        createValidNotification({
          entity_type: "Property",
          entity_id: new mongoose.Types.ObjectId(),
        })
      );

      await expect(
        notification.validate()
      ).resolves.toBeUndefined();
    });

    it.each(NOTIFICATION_ENTITY_TYPES)(
      "should accept %s as an entity type",
      async (entityType) => {
        const notification = new Notification(
          createValidNotification({
            entity_type: entityType,
            entity_id: new mongoose.Types.ObjectId(),
          })
        );

        await expect(
          notification.validate()
        ).resolves.toBeUndefined();
      }
    );

    it("should reject an unsupported entity type", async () => {
      const notification = new Notification(
        createValidNotification({
          entity_type: "UnsupportedModel",
          entity_id: new mongoose.Types.ObjectId(),
        })
      );

      await expect(notification.validate()).rejects.toMatchObject({
        errors: { entity_type: expect.anything() },
      });
    });

    it("should reject an invalid entity_id", async () => {
      const notification = new Notification(
        createValidNotification({
          entity_type: "Property",
          entity_id: "invalid-id",
        })
      );

      await expect(notification.validate()).rejects.toMatchObject({
        errors: { entity_id: expect.anything() },
      });
    });

    it("should reject entity_type without entity_id", async () => {
      const notification = new Notification(
        createValidNotification({
          entity_type: "Property",
        })
      );

      await expect(notification.validate()).rejects.toMatchObject({
        errors: { entity_id: expect.anything() },
      });
    });

    it("should reject entity_id without entity_type", async () => {
      const notification = new Notification(
        createValidNotification({
          entity_id: new mongoose.Types.ObjectId(),
        })
      );

      await expect(notification.validate()).rejects.toMatchObject({
        errors: { entity_type: expect.anything() },
      });
    });

    it("should allow both entity fields to be omitted", async () => {
      const notification = new Notification(
        createValidNotification()
      );

      await expect(
        notification.validate()
      ).resolves.toBeUndefined();
    });

    it("should trim title and body", () => {
      const notification = new Notification(
        createValidNotification({
          title: "  New Message  ",
          body: "  You have a new message.  ",
        })
      );

      expect(notification.title).toBe("New Message");
      expect(notification.body).toBe("You have a new message.");
    });

    it("should reject a title longer than 150 characters", async () => {
      const notification = new Notification(
        createValidNotification({
          title: "A".repeat(151),
        })
      );

      await expect(notification.validate()).rejects.toMatchObject({
        errors: { title: expect.anything() },
      });
    });

    it("should reject a body longer than 1000 characters", async () => {
      const notification = new Notification(
        createValidNotification({
          body: "A".repeat(1001),
        })
      );

      await expect(notification.validate()).rejects.toMatchObject({
        errors: { body: expect.anything() },
      });
    });
  });

  describe("Read Status Validation", () => {
    it("should default is_read to false", () => {
      const notification = new Notification(
        createValidNotification()
      );

      expect(notification.is_read).toBe(false);
    });

    it("should default read_at to null", () => {
      const notification = new Notification(
        createValidNotification()
      );

      expect(notification.read_at).toBeNull();
    });

    it("should accept a read notification with read_at", async () => {
      const notification = new Notification(
        createValidNotification({
          is_read: true,
          read_at: new Date(),
        })
      );

      await expect(
        notification.validate()
      ).resolves.toBeUndefined();
    });

    it("should reject a read notification without read_at", async () => {
      const notification = new Notification(
        createValidNotification({
          is_read: true,
        })
      );

      await expect(notification.validate()).rejects.toMatchObject({
        errors: { read_at: expect.anything() },
      });
    });

    it("should reject an unread notification with read_at", async () => {
      const notification = new Notification(
        createValidNotification({
          is_read: false,
          read_at: new Date(),
        })
      );

      await expect(notification.validate()).rejects.toMatchObject({
        errors: { read_at: expect.anything() },
      });
    });

it("should reject an invalid is_read value", async () => {
  const notification = new Notification(
    createValidNotification({
      is_read: "not-a-boolean",
    }),
  );

  await expect(notification.validate()).rejects.toMatchObject({
    errors: { is_read: expect.anything() },
  });
});
  });

  describe("Schema Configuration", () => {
    it("should use timestamps", () => {
      expect(Notification.schema.options.timestamps).toBe(true);
    });

    it("should use strict throw mode", () => {
      expect(Notification.schema.options.strict).toBe("throw");
    });

    it("should disable versionKey", () => {
      expect(Notification.schema.options.versionKey).toBe(false);
    });

    it("should use the correct model name", () => {
      expect(Notification.modelName).toBe("Notification");
    });

    it("should reference User for user_id", () => {
      expect(Notification.schema.path("user_id").options.ref).toBe(
        "User"
      );
    });

    it("should configure entity_id with refPath", () => {
      expect(Notification.schema.path("entity_id").options.refPath).toBe(
        "entity_type"
      );
    });

    it("should make relationship fields immutable", () => {
      expect(Notification.schema.path("user_id").options.immutable).toBe(
        true
      );

      expect(Notification.schema.path("type").options.immutable).toBe(
        true
      );

      expect(
        Notification.schema.path("entity_type").options.immutable
      ).toBe(true);

      expect(
        Notification.schema.path("entity_id").options.immutable
      ).toBe(true);
    });

    it("should require user_id and type", () => {
      expect(Notification.schema.path("user_id").isRequired).toBe(true);
      expect(Notification.schema.path("type").isRequired).toBe(true);
    });

    it("should configure the title maximum length", () => {
      expect(Notification.schema.path("title").options.maxlength).toBe(
        150
      );
    });

    it("should configure the body maximum length", () => {
      expect(Notification.schema.path("body").options.maxlength).toBe(
        1000
      );
    });
  });

  describe("Indexes", () => {
    const indexes = Notification.schema.indexes();

    it("should define a user timeline index", () => {
      const index = indexes.find(
        ([fields]) =>
          fields.user_id === 1 && fields.createdAt === -1
      );

      expect(index).toBeDefined();
      expect(index[1]).toMatchObject({
        name: "notification_user_timeline",
      });
    });

    it("should define a user read status index", () => {
      const index = indexes.find(
        ([fields]) =>
          fields.user_id === 1 &&
          fields.is_read === 1 &&
          fields.createdAt === -1
      );

      expect(index).toBeDefined();
      expect(index[1]).toMatchObject({
        name: "notification_user_read_status",
      });
    });
  });

  describe("Unknown Fields", () => {
    it("should reject unknown fields", () => {
      expect(() => {
        new Notification(
          createValidNotification({
            unexpectedField: "not-allowed",
          })
        );
      }).toThrow();
    });
  });
});
