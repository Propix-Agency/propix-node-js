import mongoose, { Schema } from 'mongoose';
import argon2 from 'argon2';

export const AUTHENTICATION_PROVIDERS = Object.freeze(['google', 'apple']);
export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const E164_PHONE_PATTERN = /^\+[1-9]\d{1,14}$/;

const externalIdentitySchema = new Schema(
  {
    provider: {
      type: String,
      enum: {
        values: AUTHENTICATION_PROVIDERS,
        message: 'Unsupported authentication provider.',
      },
      required: true,
    },
    providerUserId: {
      type: String,
      trim: true,
      required: true,
      minlength: [1, 'Provider user ID cannot be empty.'],
      maxlength: [255, 'Provider user ID cannot exceed 255 characters.'],
    },
    linkedAt: {
      type: Date,
      default: Date.now,
      required: true,
    },
  },
  { _id: false, id: false, strict: 'throw' },
);

const userAuthenticationSchema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      immutable: true,
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: [254, 'Email cannot exceed 254 characters.'],
      match: [EMAIL_PATTERN, 'Please provide a valid email address.'],
      default: null,
    },
    phone: {
      type: String,
      trim: true,
      match: [E164_PHONE_PATTERN, 'Phone must use the E.164 format.'],
      default: null,
    },
    passwordHash: {
      type: String,
      select: false,
      default: null,
      maxlength: [512, 'Password hash cannot exceed 512 characters.'],
    },
    passwordChangedAt: {
      type: Date,
      default: null,
    },
    emailVerifiedAt: {
      type: Date,
      default: null,
    },
    phoneVerifiedAt: {
      type: Date,
      default: null,
    },
    externalIdentities: {
      type: [externalIdentitySchema],
      default: [],
      validate: {
        validator(identities) {
          const seen = new Set();
          return identities.every(({ provider, providerUserId }) => {
            const key = `${provider}:${providerUserId}`;
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
          });
        },
        message: 'An external identity cannot be linked more than once to the same account.',
      },
    },
    failedLoginAttempts: {
      type: Number,
      min: 0,
      default: 0,
    },
    lockUntil: {
      type: Date,
      default: null,
    },
    lastAuthenticatedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    strict: 'throw',
    toJSON: {
      transform(_document, result) {
        delete result.passwordHash;
        delete result.email;
        delete result.phone;
        delete result.emailVerifiedAt;
        delete result.phoneVerifiedAt;
        delete result.externalIdentities;
        delete result.failedLoginAttempts;
        delete result.lockUntil;
        delete result.__v;
        return result;
      },
    },
    toObject: {
      transform(_document, result) {
        delete result.passwordHash;
        return result;
      },
    },
  },
);

userAuthenticationSchema.pre('validate', function validateAuthenticationMethods() {
  const hasEmail = Boolean(this.email);
  const hasPhone = Boolean(this.phone);
  const hasPassword = Boolean(this.passwordHash);
  const hasExternalIdentity = this.externalIdentities.length > 0;

  if (!hasEmail && !hasPhone && !hasExternalIdentity) {
    this.invalidate(
      'email',
      'At least one sign-in identity (email, phone, or external identity) is required.',
    );
  }

  if (hasPassword && !hasEmail && !hasPhone) {
    this.invalidate('passwordHash', 'A password must be associated with an email address or phone number.');
  }
});

// Instance methods.
userAuthenticationSchema.methods.isLocked = function isLocked(now = new Date()) {
  return Boolean(this.lockUntil && this.lockUntil > now);
};

userAuthenticationSchema.methods.hasPassword = function hasPassword() {
  return Boolean(this.passwordHash);
};

userAuthenticationSchema.methods.setPassword = async function setPassword(plainPassword) {
  if (typeof plainPassword !== 'string') {
    throw new TypeError('Password must be a string.');
  }
  if (plainPassword.length < PASSWORD_MIN_LENGTH || plainPassword.length > PASSWORD_MAX_LENGTH) {
    throw new RangeError(
      `Password must contain between ${PASSWORD_MIN_LENGTH} and ${PASSWORD_MAX_LENGTH} characters.`,
    );
  }

  this.passwordHash = await argon2.hash(plainPassword, {
    type: argon2.argon2id,
    memoryCost: 19_456,
    timeCost: 2,
    parallelism: 1,
  });
  this.passwordChangedAt = new Date();
  return this;
};

userAuthenticationSchema.methods.verifyPassword = async function verifyPassword(plainPassword) {
  if (!this.passwordHash || typeof plainPassword !== 'string') return false;
  return argon2.verify(this.passwordHash, plainPassword);
};

userAuthenticationSchema.methods.recordFailedLogin = function recordFailedLogin({
  maxAttempts = 5,
  lockDurationMs = 15 * 60 * 1000,
} = {}) {
  if (this.isLocked()) return this.lockUntil;

  this.failedLoginAttempts += 1;
  if (this.failedLoginAttempts >= maxAttempts) {
    this.lockUntil = new Date(Date.now() + lockDurationMs);
  }
  return this.lockUntil;
};

userAuthenticationSchema.methods.resetFailedLoginAttempts = function resetFailedLoginAttempts() {
  this.failedLoginAttempts = 0;
  this.lockUntil = null;
  return this;
};

userAuthenticationSchema.methods.markAuthenticated = function markAuthenticated(at = new Date()) {
  this.lastAuthenticatedAt = at;
  this.resetFailedLoginAttempts();
  return this;
};

userAuthenticationSchema.methods.linkExternalIdentity = function linkExternalIdentity({ provider, providerUserId }) {
  if (!AUTHENTICATION_PROVIDERS.includes(provider)) {
    throw new Error('Unsupported authentication provider.');
  }
  if (typeof providerUserId !== 'string' || !providerUserId.trim()) {
    throw new TypeError('A valid provider user ID is required.');
  }

  const exists = this.externalIdentities.some(
    (identity) => identity.provider === provider && identity.providerUserId === providerUserId.trim(),
  );
  if (exists) throw new Error('This external identity is already linked to this account.');

  this.externalIdentities.push({ provider, providerUserId: providerUserId.trim() });
  return this;
};

userAuthenticationSchema.methods.unlinkExternalIdentity = function unlinkExternalIdentity({ provider, providerUserId }) {
  const remainingIdentities = this.externalIdentities.filter(
    (identity) => !(identity.provider === provider && identity.providerUserId === providerUserId),
  );

  const hasAnotherSignInMethod = Boolean(this.passwordHash || this.email || this.phone || remainingIdentities.length);
  if (!hasAnotherSignInMethod) {
    throw new Error('Cannot remove the last available sign-in method.');
  }
  if (remainingIdentities.length === this.externalIdentities.length) {
    throw new Error('The external identity is not linked to this account.');
  }

  this.externalIdentities = remainingIdentities;
  return this;
};

// Static lookup helpers. Password hashes must be explicitly selected by the caller.
userAuthenticationSchema.statics.findByEmail = function findByEmail(email) {
  return this.findOne({ email: String(email).trim().toLowerCase() });
};

userAuthenticationSchema.statics.findByPhone = function findByPhone(phone) {
  return this.findOne({ phone: String(phone).trim() });
};

userAuthenticationSchema.statics.findByExternalIdentity = function findByExternalIdentity(provider, providerUserId) {
  return this.findOne({ externalIdentities: { $elemMatch: { provider, providerUserId } } });
};

// A User has exactly one authentication document.
userAuthenticationSchema.index(
  { userId: 1 },
  { unique: true, name: 'user_authentication_user_unique' },
);

// Contact identifiers are unique when present; absent values are not indexed.
userAuthenticationSchema.index(
  { email: 1 },
  {
    unique: true,
    name: 'user_authentication_email_unique',
    partialFilterExpression: { email: { $type: 'string' } },
  },
);
userAuthenticationSchema.index(
  { phone: 1 },
  {
    unique: true,
    name: 'user_authentication_phone_unique',
    partialFilterExpression: { phone: { $type: 'string' } },
  },
);
userAuthenticationSchema.index(
  { 'externalIdentities.provider': 1, 'externalIdentities.providerUserId': 1 },
  {
    unique: true,
    name: 'user_authentication_external_identity_unique',
    partialFilterExpression: { 'externalIdentities.provider': { $exists: true } },
  },
);

const UserAuthentication =
  mongoose.models.UserAuthentication ?? mongoose.model('UserAuthentication', userAuthenticationSchema);

export { externalIdentitySchema, userAuthenticationSchema };
export default UserAuthentication;
