import mongoose from 'mongoose';

const { Schema, model, models } = mongoose;

const geographicNameSchema = new Schema(
  {
    value: { type: String, required: true, trim: true, maxlength: 200 },
    language: { type: String, trim: true, lowercase: true, default: null, maxlength: 12 },
    normalizedValue: { type: String, trim: true, lowercase: true, maxlength: 220 },
    isPreferred: { type: Boolean, default: false },
    source: { type: String, trim: true, default: 'manual' },
  },
  { _id: false },
);

const sourceReferenceSchema = new Schema(
  {
    source: {
      type: String,
      enum: ['geonames', 'openstreetmap', 'manual'],
      required: true,
    },
    sourceId: { type: String, required: true, trim: true },
    sourceType: { type: String, trim: true, default: null },
    sourceUrl: { type: String, trim: true, default: null },
    importedAt: { type: Date, default: null },
  },
  { _id: false },
);

const geographicEntitySchema = new Schema(
  {
    entityType: {
      type: String,
      enum: [
        'country',
        'admin1',
        'admin2',
        'admin3',
        'admin4',
        'locality',
        'sublocality',
        'neighborhood',
        'street',
        'natural_feature',
        'landmark',
        'other',
      ],
      required: true,
      index: true,
    },
    category: {
      type: String,
      enum: ['administrative', 'populated_place', 'street', 'natural', 'built_environment', 'other'],
      required: true,
      index: true,
    },
    countryCode: { type: String, uppercase: true, trim: true, minlength: 2, maxlength: 2, index: true },
    parent: { type: Schema.Types.ObjectId, ref: 'GeographicEntity', default: null, index: true },
    ancestors: [{ type: Schema.Types.ObjectId, ref: 'GeographicEntity' }],
    level: { type: Number, min: 0, max: 10, default: null, index: true },
    names: {
      type: [geographicNameSchema],
      validate: {
        validator: (items) => items.length > 0,
        message: 'At least one geographic name is required.',
      },
    },
    primaryName: { type: String, required: true, trim: true, maxlength: 200 },
    normalizedName: { type: String, required: true, trim: true, lowercase: true, maxlength: 220 },
    sourceReferences: {
      type: [sourceReferenceSchema],
      default: [],
    },
    featureClass: { type: String, trim: true, uppercase: true, maxlength: 2, default: null },
    featureCode: { type: String, trim: true, uppercase: true, maxlength: 12, default: null },
    population: { type: Number, min: 0, default: null },
    elevation: { type: Number, default: null },
    timezone: { type: String, trim: true, default: null },
    location: {
      type: {
        type: String,
        enum: ['Point'],
        required: false,
      },
      coordinates: {
        type: [Number],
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
    geometry: { type: Schema.Types.Mixed, default: undefined },
    isActive: { type: Boolean, default: true, index: true },
    isVerified: { type: Boolean, default: false, index: true },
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

geographicEntitySchema.index({ location: '2dsphere' }, { sparse: true });
geographicEntitySchema.index({ geometry: '2dsphere' }, { sparse: true });
geographicEntitySchema.index({ parent: 1, entityType: 1, normalizedName: 1 });
geographicEntitySchema.index({ countryCode: 1, entityType: 1, isActive: 1 });
geographicEntitySchema.index({ normalizedName: 1, countryCode: 1 });
geographicEntitySchema.index(
  { 'sourceReferences.source': 1, 'sourceReferences.sourceId': 1 },
  { unique: true, sparse: true, name: 'unique_geographic_source_reference' },
);

geographicEntitySchema.virtual('hasLocation').get(function hasLocation() {
  return Boolean(this.location?.coordinates?.length === 2);
});

geographicEntitySchema.methods.getName = function getName(language) {
  if (!language) return this.primaryName;
  const preferred = this.names.find(
    (item) => item.language === language.toLowerCase() && item.isPreferred,
  );
  const localized = preferred || this.names.find((item) => item.language === language.toLowerCase());
  return localized?.value || this.primaryName;
};

geographicEntitySchema.methods.hasSourceReference = function hasSourceReference(source, sourceId) {
  return this.sourceReferences.some(
    (item) => item.source === source && item.sourceId === String(sourceId),
  );
};

geographicEntitySchema.methods.isDescendantOf = function isDescendantOf(entityId) {
  return this.ancestors.some((id) => id.equals(entityId));
};

geographicEntitySchema.statics.findBySource = function findBySource(source, sourceId) {
  return this.findOne({ sourceReferences: { $elemMatch: { source, sourceId: String(sourceId) } } });
};

geographicEntitySchema.statics.findChildren = function findChildren(parentId, options = {}) {
  const filter = { parent: parentId, isActive: true };
  if (options.entityType) filter.entityType = options.entityType;
  return this.find(filter).sort({ normalizedName: 1 });
};

geographicEntitySchema.query.active = function active() {
  return this.where({ isActive: true });
};

geographicEntitySchema.query.inCountry = function inCountry(countryCode) {
  return this.where({ countryCode: String(countryCode).toUpperCase() });
};

export const GeographicEntity =
  models.GeographicEntity || model('GeographicEntity', geographicEntitySchema);

export default GeographicEntity;
