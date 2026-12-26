
import mongoose from "mongoose";

export const SHARE_TARGET_TYPES = [
  "Property",
  "Service",
  "Post",
];

export const SHARE_CHANNELS = [
  "native",
  "copy_link",
  "whatsapp",
  "facebook",
  "messenger",
  "other",
];

const shareSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },

    target_type: {
      type: String,
      required: true,
      enum: SHARE_TARGET_TYPES,
      immutable: true,
    },

    target_id: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      refPath: "target_type",
      immutable: true,
    },

    channel: {
      type: String,
      required: true,
      enum: SHARE_CHANNELS,
      immutable: true,
    },
  },
  {
    timestamps: true,
    strict: "throw",
    versionKey: false,
  }
);

// Retrieve shares belonging to a target.
shareSchema.index(
  {
    target_type: 1,
    target_id: 1,
    createdAt: -1,
  },
  { name: "share_target_lookup" }
);

// Retrieve shares created by a user.
shareSchema.index(
  { user: 1, createdAt: -1 },
  { name: "share_user_lookup" }
);

// Analyze sharing channels for a target.
shareSchema.index(
  {
    target_type: 1,
    target_id: 1,
    channel: 1,
  },
  { name: "share_channel_lookup" }
);

const Share =
  mongoose.models.Share ||
  mongoose.model("Share", shareSchema);

export default Share;


/*
مثال على المشاركة
{
  user: userId,
  target_type: "Property",
  target_id: propertyId,
  channel: "whatsapp"
}

قرار مهم: هذا النموذج يسجل محاولة المشاركة التي نفذها المستخدم من التطبيق، لكنه لا يثبت أن المستلم فتح الرابط أو شاهد المحتوى. لا ينبغي اعتبار عدد المشاركات مساوياً لعدد المشاهدات.
*/
