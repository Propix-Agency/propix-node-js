import mongoose from "mongoose";
import { describe, expect, it } from "vitest";

import Message, { ATTACHMENT_TYPES, MESSAGE_TYPES } from "./message.model.js";

const createValidAttachment = (overrides = {}) => ({
  type: "image",
  storagePath: "messages/image-001.jpg",
  mimeType: "image/jpeg",
  size: 1024,
  ...overrides,
});

const createValidReceipt = (overrides = {}) => ({
  user: new mongoose.Types.ObjectId(),
  ...overrides,
});

const createValidMessage = (overrides = {}) =>
  new Message({
    conversation: new mongoose.Types.ObjectId(),
    sender: new mongoose.Types.ObjectId(),
    type: "text",
    content: "Hello!",
    ...overrides,
  });

describe("Message Model", () => {
  describe("Schema Validation", () => {
    it("should create a valid text message", async () => {
      const message = createValidMessage();

      await expect(message.validate()).resolves.toBeUndefined();
    });

    it("should require conversation", async () => {
      const message = createValidMessage({
        conversation: undefined,
      });

      await expect(message.validate()).rejects.toThrow();
    });

    it("should require sender", async () => {
      const message = createValidMessage({
        sender: undefined,
      });

      await expect(message.validate()).rejects.toThrow();
    });

    it("should default missing type to text", async () => {
      const message = createValidMessage({
        type: undefined,
      });

      expect(message.type).toBe("text");

      await expect(message.validate()).resolves.toBeUndefined();
    });

    it("should reject an invalid conversation ObjectId", async () => {
      const message = createValidMessage({
        conversation: "invalid-id",
      });

      await expect(message.validate()).rejects.toThrow();
    });

    it("should reject an invalid sender ObjectId", async () => {
      const message = createValidMessage({
        sender: "invalid-id",
      });

      await expect(message.validate()).rejects.toThrow();
    });

    it.each(MESSAGE_TYPES)(
      "should accept %s as message type when its requirements are met",
      async (type) => {
        const overrides =
          type === "text"
            ? { type, content: "Hello!" }
            : {
                type,
                content: "",
                attachments: [
                  createValidAttachment({
                    type: type === "media" ? "image" : "file",
                  }),
                ],
              };

        const message = createValidMessage(overrides);

        await expect(message.validate()).resolves.toBeUndefined();
      },
    );

    it("should reject an unsupported message type", async () => {
      const message = createValidMessage({
        type: "location",
      });

      await expect(message.validate()).rejects.toThrow();
    });

    it("should trim content", async () => {
      const message = createValidMessage({
        content: "  Hello there!  ",
      });

      await message.validate();

      expect(message.content).toBe("Hello there!");
    });

    it("should reject content longer than 5000 characters", async () => {
      const message = createValidMessage({
        content: "a".repeat(5001),
      });

      await expect(message.validate()).rejects.toThrow();
    });

    it("should accept content with exactly 5000 characters", async () => {
      const message = createValidMessage({
        content: "a".repeat(5000),
      });

      await expect(message.validate()).resolves.toBeUndefined();
    });

    it("should reject a text message without content or attachments", async () => {
      const message = createValidMessage({
        type: "text",
        content: "",
        attachments: [],
      });

      await expect(message.validate()).rejects.toThrow(
        "Text messages must contain content.",
      );
    });

    it("should reject unknown fields", () => {
      expect(() =>
        createValidMessage({
          unknownField: "not allowed",
        }),
      ).toThrow(mongoose.Error.StrictModeError);
    });
  });

  describe("Message Type Validation", () => {
    it("should require content for text messages", async () => {
      const message = createValidMessage({
        type: "text",
        content: "",
      });

      await expect(message.validate()).rejects.toThrow(
        "Text messages must contain content.",
      );
    });

    it("should reject attachments in text messages", async () => {
      const message = createValidMessage({
        type: "text",
        content: "Hello!",
        attachments: [createValidAttachment()],
      });

      await expect(message.validate()).rejects.toThrow(
        "Text messages cannot contain attachments.",
      );
    });

    it("should require attachments for media messages", async () => {
      const message = createValidMessage({
        type: "media",
        content: "",
        attachments: [],
      });

      await expect(message.validate()).rejects.toThrow(
        "Media and file messages must contain at least one attachment.",
      );
    });

    it("should require attachments for file messages", async () => {
      const message = createValidMessage({
        type: "file",
        content: "",
        attachments: [],
      });

      await expect(message.validate()).rejects.toThrow(
        "Media and file messages must contain at least one attachment.",
      );
    });

    it("should reject file attachments in media messages", async () => {
      const message = createValidMessage({
        type: "media",
        content: "",
        attachments: [createValidAttachment({ type: "file" })],
      });

      await expect(message.validate()).rejects.toThrow(
        "Media messages can only contain image, video, or audio attachments.",
      );
    });

    it("should accept image attachments in media messages", async () => {
      const message = createValidMessage({
        type: "media",
        content: "",
        attachments: [createValidAttachment({ type: "image" })],
      });

      await expect(message.validate()).resolves.toBeUndefined();
    });

    it("should accept video attachments in media messages", async () => {
      const message = createValidMessage({
        type: "media",
        content: "",
        attachments: [
          createValidAttachment({
            type: "video",
            mimeType: "video/mp4",
          }),
        ],
      });

      await expect(message.validate()).resolves.toBeUndefined();
    });

    it("should accept audio attachments in media messages", async () => {
      const message = createValidMessage({
        type: "media",
        content: "",
        attachments: [
          createValidAttachment({
            type: "audio",
            mimeType: "audio/mpeg",
          }),
        ],
      });

      await expect(message.validate()).resolves.toBeUndefined();
    });

    it("should reject non-file attachments in file messages", async () => {
      const message = createValidMessage({
        type: "file",
        content: "",
        attachments: [createValidAttachment({ type: "image" })],
      });

      await expect(message.validate()).rejects.toThrow(
        "File messages can only contain file attachments.",
      );
    });

    it("should accept file attachments in file messages", async () => {
      const message = createValidMessage({
        type: "file",
        content: "",
        attachments: [
          createValidAttachment({
            type: "file",
            mimeType: "application/pdf",
          }),
        ],
      });

      await expect(message.validate()).resolves.toBeUndefined();
    });

    it("should allow content together with media attachments", async () => {
      const message = createValidMessage({
        type: "media",
        content: "Check this out!",
        attachments: [createValidAttachment()],
      });

      await expect(message.validate()).resolves.toBeUndefined();
    });
  });

  describe("Attachment Validation", () => {
    it("should accept a valid attachment", async () => {
      const message = createValidMessage({
        type: "media",
        content: "",
        attachments: [createValidAttachment()],
      });

      await expect(message.validate()).resolves.toBeUndefined();
    });

    it.each(ATTACHMENT_TYPES)(
      "should accept %s as attachment type",
      async (type) => {
        const messageType = type === "file" ? "file" : "media";

        const message = createValidMessage({
          type: messageType,
          content: "",
          attachments: [
            createValidAttachment({
              type,
              mimeType:
                type === "image"
                  ? "image/jpeg"
                  : type === "video"
                    ? "video/mp4"
                    : type === "audio"
                      ? "audio/mpeg"
                      : "application/pdf",
            }),
          ],
        });

        await expect(message.validate()).resolves.toBeUndefined();
      },
    );

    it("should reject an unsupported attachment type", async () => {
      const message = createValidMessage({
        type: "media",
        content: "",
        attachments: [createValidAttachment({ type: "document" })],
      });

      await expect(message.validate()).rejects.toThrow();
    });

    it("should require attachment type", async () => {
      const attachment = createValidAttachment();
      delete attachment.type;

      const message = createValidMessage({
        type: "media",
        content: "",
        attachments: [attachment],
      });

      await expect(message.validate()).rejects.toThrow();
    });

    it("should require attachment storagePath", async () => {
      const attachment = createValidAttachment();
      delete attachment.storagePath;

      const message = createValidMessage({
        type: "media",
        content: "",
        attachments: [attachment],
      });

      await expect(message.validate()).rejects.toThrow();
    });

    it("should require attachment mimeType", async () => {
      const attachment = createValidAttachment();
      delete attachment.mimeType;

      const message = createValidMessage({
        type: "media",
        content: "",
        attachments: [attachment],
      });

      await expect(message.validate()).rejects.toThrow();
    });

    it("should require attachment size", async () => {
      const attachment = createValidAttachment();
      delete attachment.size;

      const message = createValidMessage({
        type: "media",
        content: "",
        attachments: [attachment],
      });

      await expect(message.validate()).rejects.toThrow();
    });

    it("should reject attachment size less than 1", async () => {
      const message = createValidMessage({
        type: "media",
        content: "",
        attachments: [createValidAttachment({ size: 0 })],
      });

      await expect(message.validate()).rejects.toThrow();
    });

    it("should reject decimal attachment size", async () => {
      const message = createValidMessage({
        type: "media",
        content: "",
        attachments: [createValidAttachment({ size: 1024.5 })],
      });

      await expect(message.validate()).rejects.toThrow();
    });

    it("should reject attachment storagePath longer than 500 characters", async () => {
      const message = createValidMessage({
        type: "media",
        content: "",
        attachments: [
          createValidAttachment({
            storagePath: "a".repeat(501),
          }),
        ],
      });

      await expect(message.validate()).rejects.toThrow();
    });

    it("should reject attachment fileName longer than 255 characters", async () => {
      const message = createValidMessage({
        type: "media",
        content: "",
        attachments: [
          createValidAttachment({
            fileName: "a".repeat(256),
          }),
        ],
      });

      await expect(message.validate()).rejects.toThrow();
    });

    it("should reject attachment mimeType longer than 100 characters", async () => {
      const message = createValidMessage({
        type: "media",
        content: "",
        attachments: [
          createValidAttachment({
            mimeType: "a".repeat(101),
          }),
        ],
      });

      await expect(message.validate()).rejects.toThrow();
    });

    it("should reject negative durationSeconds", async () => {
      const message = createValidMessage({
        type: "media",
        content: "",
        attachments: [
          createValidAttachment({
            type: "video",
            mimeType: "video/mp4",
            durationSeconds: -1,
          }),
        ],
      });

      await expect(message.validate()).rejects.toThrow();
    });

    it("should accept zero durationSeconds", async () => {
      const message = createValidMessage({
        type: "media",
        content: "",
        attachments: [
          createValidAttachment({
            type: "video",
            mimeType: "video/mp4",
            durationSeconds: 0,
          }),
        ],
      });

      await expect(message.validate()).resolves.toBeUndefined();
    });

    it("should reject durationSeconds for image attachments", async () => {
      const message = createValidMessage({
        type: "media",
        content: "",
        attachments: [
          createValidAttachment({
            type: "image",
            durationSeconds: 10,
          }),
        ],
      });

      await expect(message.validate()).rejects.toThrow(
        "Duration is only allowed for video and audio attachments.",
      );
    });

    it("should reject decimal durationSeconds", async () => {
      const message = createValidMessage({
        type: "media",
        content: "",
        attachments: [
          createValidAttachment({
            type: "video",
            mimeType: "video/mp4",
            durationSeconds: 10.5,
          }),
        ],
      });

      await expect(message.validate()).rejects.toThrow(
        "Attachment duration must be an integer.",
      );
    });

    it("should accept thumbnailPath for audio attachments", async () => {
      const message = createValidMessage({
        type: "media",
        content: "",
        attachments: [
          createValidAttachment({
            type: "audio",
            mimeType: "audio/mpeg",
            thumbnailPath: "messages/audio-cover.jpg",
          }),
        ],
      });

      await expect(message.validate()).resolves.toBeUndefined();
    });

    it("should reject thumbnailPath for file attachments", async () => {
      const message = createValidMessage({
        type: "file",
        content: "",
        attachments: [
          createValidAttachment({
            type: "file",
            mimeType: "application/pdf",
            thumbnailPath: "messages/document-thumbnail.jpg",
          }),
        ],
      });

      await expect(message.validate()).rejects.toThrow(
        "Thumbnail is not allowed for file attachments.",
      );
    });

    it("should reject thumbnailPath longer than 500 characters", async () => {
      const message = createValidMessage({
        type: "media",
        content: "",
        attachments: [
          createValidAttachment({
            thumbnailPath: "a".repeat(501),
          }),
        ],
      });

      await expect(message.validate()).rejects.toThrow();
    });

    it("should trim attachment string fields", async () => {
      const message = createValidMessage({
        type: "media",
        content: "",
        attachments: [
          createValidAttachment({
            storagePath: "  messages/image.jpg  ",
            fileName: "  image.jpg  ",
            mimeType: "  image/jpeg  ",
          }),
        ],
      });

      await message.validate();

      expect(message.attachments[0].storagePath).toBe("messages/image.jpg");
      expect(message.attachments[0].fileName).toBe("image.jpg");
      expect(message.attachments[0].mimeType).toBe("image/jpeg");
    });

    it("should allow up to 10 attachments", async () => {
      const message = createValidMessage({
        type: "media",
        content: "",
        attachments: Array.from({ length: 10 }, () => createValidAttachment()),
      });

      await expect(message.validate()).resolves.toBeUndefined();
    });

    it("should reject more than 10 attachments", async () => {
      const message = createValidMessage({
        type: "media",
        content: "",
        attachments: Array.from({ length: 11 }, () => createValidAttachment()),
      });

      await expect(message.validate()).rejects.toThrow(
        "A message cannot contain more than 10 attachments.",
      );
    });

    it("should not create an _id for attachment subdocuments", () => {
      const message = createValidMessage({
        type: "media",
        content: "",
        attachments: [createValidAttachment()],
      });

      expect(message.attachments[0]._id).toBeUndefined();
    });

    it("should reject unknown attachment fields", () => {
      const message = createValidMessage({
        type: "media",
        content: "",
        attachments: [createValidAttachment()],
      });

      expect(() => {
        message.attachments[0].set("unknownField", "not allowed");
      }).toThrow(mongoose.Error.StrictModeError);
    });
  });

  describe("Read Receipt Validation", () => {
    it("should accept a valid read receipt", async () => {
      const message = createValidMessage({
        readBy: [createValidReceipt()],
      });

      await expect(message.validate()).resolves.toBeUndefined();
    });

    it("should require receipt user", async () => {
      const receipt = createValidReceipt();
      delete receipt.user;

      const message = createValidMessage({
        readBy: [receipt],
      });

      await expect(message.validate()).rejects.toThrow();
    });

    it("should reject an invalid receipt user ObjectId", async () => {
      const message = createValidMessage({
        readBy: [createValidReceipt({ user: "invalid-id" })],
      });

      await expect(message.validate()).rejects.toThrow();
    });

    it("should default readAt to the current date", () => {
      const before = new Date();

      const message = createValidMessage({
        readBy: [createValidReceipt()],
      });

      const after = new Date();

      const readAt = message.readBy[0].readAt;

      expect(readAt).toBeInstanceOf(Date);
      expect(readAt.getTime()).toBeGreaterThanOrEqual(before.getTime());
      expect(readAt.getTime()).toBeLessThanOrEqual(after.getTime());
    });

        it("should reject null readAt", async () => {
          const message = createValidMessage({
            readBy: [
              createValidReceipt({
                readAt: null,
              }),
            ],
          });

          await expect(message.validate()).rejects.toThrow();
        });

    it("should reject duplicate reader users", async () => {
      const userId = new mongoose.Types.ObjectId();

      const message = createValidMessage({
        readBy: [
          createValidReceipt({ user: userId }),
          createValidReceipt({ user: userId }),
        ],
      });

      await expect(message.validate()).rejects.toThrow(
        "A user can only appear once in the read receipts.",
      );
    });

    it("should allow different reader users", async () => {
      const message = createValidMessage({
        readBy: [createValidReceipt(), createValidReceipt()],
      });

      await expect(message.validate()).resolves.toBeUndefined();
    });

    it("should not create an _id for read receipt subdocuments", () => {
      const message = createValidMessage({
        readBy: [createValidReceipt()],
      });

      expect(message.readBy[0]._id).toBeUndefined();
    });

    it("should reject unknown read receipt fields", () => {
      const message = createValidMessage({
        readBy: [createValidReceipt()],
      });

      expect(() => {
        message.readBy[0].set("unknownField", "not allowed");
      }).toThrow(mongoose.Error.StrictModeError);
    });
  });

  describe("Reply Validation", () => {
    it("should allow replyTo to be null", async () => {
      const message = createValidMessage({
        replyTo: null,
      });

      await expect(message.validate()).resolves.toBeUndefined();
    });

    it("should reject an invalid replyTo ObjectId", async () => {
      const message = createValidMessage({
        replyTo: "invalid-id",
      });

      await expect(message.validate()).rejects.toThrow();
    });

    it("should reject a message replying to itself", async () => {
      const message = createValidMessage();

      message.replyTo = message._id;

      await expect(message.validate()).rejects.toThrow(
        "A message cannot reply to itself.",
      );
    });
  });

  describe("Deletion Validation", () => {
    it("should allow a message without deletion metadata", async () => {
      const message = createValidMessage({
        deletedAt: null,
        deletedBy: null,
      });

      await expect(message.validate()).resolves.toBeUndefined();
    });

    it("should reject deletedAt without deletedBy", async () => {
      const message = createValidMessage({
        deletedAt: new Date(),
        deletedBy: null,
      });

      await expect(message.validate()).rejects.toThrow(
        "The user who deleted the message is required.",
      );
    });

    it("should reject deletedBy without deletedAt", async () => {
      const message = createValidMessage({
        deletedAt: null,
        deletedBy: new mongoose.Types.ObjectId(),
      });

      await expect(message.validate()).rejects.toThrow(
        "Deletion date is required when deletedBy is set.",
      );
    });

    it("should accept valid deletion metadata", async () => {
      const message = createValidMessage({
        deletedAt: new Date(),
        deletedBy: new mongoose.Types.ObjectId(),
      });

      await expect(message.validate()).resolves.toBeUndefined();
    });

    it("should reject an invalid deletedBy ObjectId", async () => {
      const message = createValidMessage({
        deletedAt: new Date(),
        deletedBy: "invalid-id",
      });

      await expect(message.validate()).rejects.toThrow();
    });

        it("should reject an invalid deletedAt date", async () => {
          const message = createValidMessage({
            deletedAt: "invalid-date",
            deletedBy: new mongoose.Types.ObjectId(),
          });

          await expect(message.validate()).rejects.toThrow();
        });
  });

  describe("Default Values", () => {
    it("should default type to text", () => {
      const message = createValidMessage({
        type: undefined,
      });

      expect(message.type).toBe("text");
    });

    it("should default content to an empty string", () => {
      const message = createValidMessage({
        content: undefined,
      });

      expect(message.content).toBe("");
    });

    it("should default attachments to an empty array", () => {
      const message = createValidMessage({
        attachments: undefined,
      });

      expect(message.attachments).toEqual([]);
    });

    it("should default readBy to an empty array", () => {
      const message = createValidMessage({
        readBy: undefined,
      });

      expect(message.readBy).toEqual([]);
    });

    it("should default replyTo to null", () => {
      const message = createValidMessage({
        replyTo: undefined,
      });

      expect(message.replyTo).toBeNull();
    });

    it("should default editedAt to null", () => {
      const message = createValidMessage({
        editedAt: undefined,
      });

      expect(message.editedAt).toBeNull();
    });

    it("should default deletedAt to null", () => {
      const message = createValidMessage({
        deletedAt: undefined,
      });

      expect(message.deletedAt).toBeNull();
    });

    it("should default deletedBy to null", () => {
      const message = createValidMessage({
        deletedBy: undefined,
      });

      expect(message.deletedBy).toBeNull();
    });

    it("should default optional attachment fields", () => {
      const message = createValidMessage({
        type: "media",
        content: "",
        attachments: [
          createValidAttachment({
            fileName: undefined,
            durationSeconds: undefined,
            thumbnailPath: undefined,
          }),
        ],
      });

      expect(message.attachments[0].fileName).toBe("");
      expect(message.attachments[0].durationSeconds).toBeNull();
      expect(message.attachments[0].thumbnailPath).toBeNull();
    });
  });

  describe("Schema Configuration", () => {
    it("should use timestamps", () => {
      expect(Message.schema.options.timestamps).toBe(true);
    });

    it("should use strict throw mode", () => {
      expect(Message.schema.options.strict).toBe("throw");
    });

    it("should disable versionKey", () => {
      expect(Message.schema.options.versionKey).toBe(false);
    });

    it("should use the correct model name", () => {
      expect(Message.modelName).toBe("Message");
    });

    it("should reference Conversation for conversation", () => {
      expect(Message.schema.path("conversation").options.ref).toBe(
        "Conversation",
      );
    });

    it("should reference User for sender", () => {
      expect(Message.schema.path("sender").options.ref).toBe("User");
    });

    it("should reference Message for replyTo", () => {
      expect(Message.schema.path("replyTo").options.ref).toBe("Message");
    });

    it("should reference User for deletedBy", () => {
      expect(Message.schema.path("deletedBy").options.ref).toBe("User");
    });

    it("should make conversation and sender immutable", () => {
      expect(Message.schema.path("conversation").options.immutable).toBe(true);

      expect(Message.schema.path("sender").options.immutable).toBe(true);
    });

    it("should make type immutable", () => {
      expect(Message.schema.path("type").options.immutable).toBe(true);
    });

    it("should make replyTo immutable", () => {
      expect(Message.schema.path("replyTo").options.immutable).toBe(true);
    });

    it("should configure attachment schema with strict throw", () => {
      const attachmentSchema = Message.schema.path("attachments").schema;

      expect(attachmentSchema.options.strict).toBe("throw");
    });

    it("should configure read receipt schema with strict throw", () => {
      const receiptSchema = Message.schema.path("readBy").schema;

      expect(receiptSchema.options.strict).toBe("throw");
    });

    it("should disable attachment subdocument _id", () => {
      const attachmentSchema = Message.schema.path("attachments").schema;

      expect(attachmentSchema.options._id).toBe(false);
    });

    it("should disable read receipt subdocument _id", () => {
      const receiptSchema = Message.schema.path("readBy").schema;

      expect(receiptSchema.options._id).toBe(false);
    });

    it("should use the expected message types", () => {
      expect(Message.schema.path("type").enumValues).toEqual(MESSAGE_TYPES);
    });

    it("should use the expected attachment types", () => {
      const attachmentSchema = Message.schema.path("attachments").schema;

      expect(attachmentSchema.path("type").enumValues).toEqual(
        ATTACHMENT_TYPES,
      );
    });
  });

  describe("Indexes", () => {
    const indexes = Message.schema.indexes();

    it("should define a conversation message history index", () => {
      const index = indexes.find(
        ([fields]) => fields.conversation === 1 && fields.createdAt === 1,
      );

      expect(index).toBeDefined();
      expect(index[1].name).toBe("conversation_message_history");
    });

    it("should define a sender message history index", () => {
      const index = indexes.find(
        ([fields]) => fields.sender === 1 && fields.createdAt === -1,
      );

      expect(index).toBeDefined();
      expect(index[1].name).toBe("sender_message_history");
    });

    it("should define a message replies index", () => {
      const index = indexes.find(([fields]) => fields.replyTo === 1);

      expect(index).toBeDefined();
      expect(index[1].name).toBe("message_replies");
    });

    it("should define exactly three indexes", () => {
      expect(indexes).toHaveLength(3);
    });
  });
});
