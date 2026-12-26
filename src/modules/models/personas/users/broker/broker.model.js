import mongoose from "mongoose";

export const BROKER_TYPES = ["independent", "agency", "company"];

export const BROKER_AREA_TYPES = ["city", "region"];

const serviceAreaSchema = new mongoose.Schema(
  {
    area_type: {
      type: String,
      enum: BROKER_AREA_TYPES,
      required: true,
    },

    area_id: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      ref: function () {
        return this.area_type === "city" ? "City" : "Region";
      },
    },
  },
  {
    _id: false,
    strict: "throw",
  },
);

const brokerSchema = new mongoose.Schema(
  {
    user_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },

    broker_type: {
      type: String,
      enum: BROKER_TYPES,
      required: true,
    },

    business_name: {
      type: String,
      trim: true,
      maxlength: 120,
      default: null,
    },

    bio: {
      type: String,
      trim: true,
      maxlength: 500,
      default: null,
    },

    languages: {
      type: [
        {
          type: String,
          trim: true,
          lowercase: true,
          maxlength: 10,
        },
      ],
      required: true,
      validate: {
        validator: (languages) =>
          Array.isArray(languages) && languages.length > 0,
        message: "At least one language is required.",
      },
    },

    service_areas: {
      type: [serviceAreaSchema],
      default: [],
      validate: {
        validator: (areas) => {
          if (!Array.isArray(areas)) return false;

          const uniqueAreas = new Set(
            areas.map((area) => `${area.area_type}:${area.area_id}`),
          );

          return uniqueAreas.size === areas.length;
        },
        message: "Service areas must not contain duplicates.",
      },
    },

    license_number: {
      type: String,
      trim: true,
      maxlength: 100,
      default: null,
    },
  },
  {
    timestamps: true,
    strict: "throw",
    versionKey: false,
  },
);

// A user can have only one BrokerProfile.
brokerSchema.index({ user_id: 1 }, { unique: true });

const BrokerProfile = mongoose.model("BrokerProfile", brokerSchema);

export default BrokerProfile;


/*
ملاحظات على التصميم
- broker_type يحدد تصنيف الوسيط، وليس نوع نشاط تجاري منفصلًا.
- business_name اختياري، مثل OwnerProfile.
- languages تقبل رموز اللغات مثل ar وen، وتُحفظ بأحرف صغيرة.
- service_areas يمكن أن تحتوي على مدينة أو منطقة.
- area_id يستخدم مرجعًا ديناميكيًا: City أو Region.
- لا نضيف license_number كحقل إلزامي؛ لأن الوسيط المستقل قد لا يحتاج إلى ترخيص تجاري ضمن شروط الإطلاق الحالية.
*/
