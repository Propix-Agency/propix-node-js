import mongoose from 'mongoose';

const { Schema, model, models } = mongoose;

const addressSchema = new Schema(
  {
    country: {
      type: Schema.Types.ObjectId,
      ref: 'GeographicEntity',
      required: true,
      validate: {
        validator: async function validateCountry(value) {
          const entity = await mongoose.model('GeographicEntity').findById(value).select('entityType');
          return entity?.entityType === 'country';
        },
        message: 'Country must reference a GeographicEntity with entityType "country".',
      },
    },
    administrativeArea: { type: Schema.Types.ObjectId, ref: 'GeographicEntity', default: null },
    district: { type: Schema.Types.ObjectId, ref: 'GeographicEntity', default: null },
    locality: { type: Schema.Types.ObjectId, ref: 'GeographicEntity', default: null },
    neighborhood: { type: Schema.Types.ObjectId, ref: 'GeographicEntity', default: null },
    street: { type: String, trim: true, maxlength: 200, default: null },
    building: { type: String, trim: true, maxlength: 100, default: null },
    floor: { type: String, trim: true, maxlength: 30, default: null },
    unit: { type: String, trim: true, maxlength: 30, default: null },
    addressLine1: { type: String, trim: true, maxlength: 250, default: null },
    addressLine2: { type: String, trim: true, maxlength: 250, default: null },
    postalCode: { type: String, trim: true, maxlength: 20, default: null },
    landmark: { type: String, trim: true, maxlength: 200, default: null },
    formattedAddress: { type: String, trim: true, maxlength: 500, default: null },
    location: {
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
          validator: (coordinates) =>
            coordinates.length === 2 &&
            coordinates.every(Number.isFinite) &&
            coordinates[0] >= -180 && coordinates[0] <= 180 &&
            coordinates[1] >= -90 && coordinates[1] <= 90,
          message: 'Location must contain valid [longitude, latitude] coordinates.',
        },
      },
    },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    isVerified: { type: Boolean, default: false, index: true },
    isActive: { type: Boolean, default: true, index: true },
    metadata: { type: Schema.Types.Mixed, default: undefined },
  },
  {
    timestamps: true,
    strict: 'throw',
    minimize: false,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  },
);

addressSchema.index({ location: '2dsphere' });
addressSchema.index({ country: 1, administrativeArea: 1, district: 1, locality: 1 });
addressSchema.index({ createdBy: 1, createdAt: -1 });

addressSchema.virtual('coordinates').get(function coordinates() {
  return this.location?.coordinates ?? null;
});

addressSchema.methods.getCoordinates = function getCoordinates() {
  return this.location?.coordinates ?? null;
};

addressSchema.methods.format = function format(separator = ', ') {
  const getEntityName = (entity) =>
    entity && typeof entity === 'object'
      ? entity.primaryName || entity.name || ''
      : '';

  return [
    this.addressLine1,
    this.addressLine2,
    this.street,
    this.building,
    getEntityName(this.locality),
    getEntityName(this.district),
    getEntityName(this.administrativeArea),
    getEntityName(this.country),
    this.postalCode,
  ]
    .filter(Boolean)
    .join(separator);
};

addressSchema.statics.findNearby = function findNearby({ coordinates, maxDistance = 5000, limit = 20 }) {
  if (!Array.isArray(coordinates) || coordinates.length !== 2) {
    throw new TypeError('coordinates must be [longitude, latitude].');
  }
  return this.find({
    isActive: true,
    location: {
      $near: {
        $geometry: { type: 'Point', coordinates },
        $maxDistance: maxDistance,
      },
    },
  }).limit(Math.min(Math.max(Number(limit) || 20, 1), 100));
};

addressSchema.query.active = function active() {
  return this.where({ isActive: true });
};

export const Address = models.Address || model('Address', addressSchema);

export default Address;
