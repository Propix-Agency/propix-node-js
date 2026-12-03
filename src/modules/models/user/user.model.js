import mongoose, { Schema } from 'mongoose';

export const USER_STATUSES = Object.freeze(['pending', 'active', 'suspended', 'disabled']);

const NAME_MAX_LENGTH = 80;
const ALIAS_MAX_LENGTH = 60;
const BIO_MAX_LENGTH = 1000;

const avatarSchema = new Schema(
  {
    url: {
      type: String,
      trim: true,
      maxlength: [2048, 'Avatar URL cannot exceed 2048 characters.'],
    },
    storageKey: {
      type: String,
      trim: true,
      maxlength: [512, 'Avatar storage key cannot exceed 512 characters.'],
    },
    updatedAt: Date,
  },
  { _id: false, id: false, strict: 'throw' },
);

const geoJSONPointSchema = new Schema(
  {
    type: {
      type: String,
      enum: ['Point'],
      required: true,
      default: 'Point',
    },
    coordinates: {
      type: [Number],
      required: true,
      validate: {
        validator(coordinates) {
          if (!Array.isArray(coordinates) || coordinates.length !== 2) return false;
          const [longitude, latitude] = coordinates;
          return (
            Number.isFinite(longitude) &&
            Number.isFinite(latitude) &&
            longitude >= -180 &&
            longitude <= 180 &&
            latitude >= -90 &&
            latitude <= 90
          );
        },
        message: 'GeoJSON coordinates must be [longitude, latitude] within valid bounds.',
      },
    },
  },
  { _id: false, id: false, strict: 'throw' },
);

const userSchema = new Schema(
  {
    firstName: {
      type: String,
      trim: true,
      maxlength: [NAME_MAX_LENGTH, `First name cannot exceed ${NAME_MAX_LENGTH} characters.`],
      default: null,
    },
    lastName: {
      type: String,
      trim: true,
      maxlength: [NAME_MAX_LENGTH, `Last name cannot exceed ${NAME_MAX_LENGTH} characters.`],
      default: null,
    },
    aliasName: {
      type: String,
      trim: true,
      maxlength: [ALIAS_MAX_LENGTH, `Display name cannot exceed ${ALIAS_MAX_LENGTH} characters.`],
      default: null,
    },
    avatar: {
      type: avatarSchema,
      default: undefined,
    },
    bio: {
      type: String,
      trim: true,
      maxlength: [BIO_MAX_LENGTH, `Bio cannot exceed ${BIO_MAX_LENGTH} characters.`],
      default: null,
    },
    address: {
      type: Schema.Types.ObjectId,
      ref: 'Address',
      default: null,
    },
    location: {
      type: geoJSONPointSchema,
      default: undefined,
    },
    accountStatus: {
      type: String,
      enum: {
        values: USER_STATUSES,
        message: 'Invalid user account status.',
      },
      required: true,
      default: 'pending',
    },
    deletedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    strict: 'throw',
    versionKey: '__v',
    toJSON: {
      virtuals: true,
      transform(_document, result) {
        delete result.__v;
        delete result.address;
        delete result.location;
        if (result.avatar) delete result.avatar.storageKey;
        return result;
      },
    },
    toObject: { virtuals: true },
    query: {
      active() {
        return this.where({ accountStatus: 'active', deletedAt: null });
      },
      notDeleted() {
        return this.where({ deletedAt: null });
      },
    },
  },
);

// Derived values are not persisted in MongoDB.
userSchema.virtual('fullName').get(function getFullName() {
  return [this.firstName, this.lastName].filter(Boolean).join(' ').trim();
});

userSchema.virtual('hasLocation').get(function hasLocation() {
  return Boolean(this.location?.coordinates?.length === 2);
});

// Instance methods.
userSchema.methods.isActive = function isActive() {
  return this.accountStatus === 'active' && !this.deletedAt;
};

userSchema.methods.isDeleted = function isDeleted() {
  return Boolean(this.deletedAt);
};

userSchema.methods.toPublicJSON = function toPublicJSON() {
  return {
    id: this.id,
    firstName: this.firstName,
    lastName: this.lastName,
    fullName: this.fullName,
    aliasName: this.aliasName,
    avatar: this.avatar ?? null,
    bio: this.bio,
    accountStatus: this.accountStatus,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

// Static methods.
userSchema.statics.findActiveById = function findActiveById(userId) {
  return this.findOne({ _id: userId, accountStatus: 'active', deletedAt: null });
};

userSchema.statics.findAvailableById = function findAvailableById(userId) {
  return this.findOne({
    _id: userId,
    accountStatus: { $in: ['pending', 'active'] },
    deletedAt: null,
  });
};

// A 2dsphere index enables proximity and containment queries on GeoJSON points.
userSchema.index({ location: '2dsphere' }, { name: 'user_location_2dsphere', sparse: true });
userSchema.index({ accountStatus: 1, createdAt: -1 }, { name: 'user_status_created_at' });
userSchema.index({ deletedAt: 1 }, { name: 'user_deleted_at' });

const User = mongoose.models.User ?? mongoose.model('User', userSchema);

export { avatarSchema, geoJSONPointSchema, userSchema };
export default User;
