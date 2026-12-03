import mongoose from 'mongoose';
import GeographicEntity from '../../models/geographicEntity/geographicEntity.model.js';
import Address from '../../models/address/address.model.js';
import {
  createGeographicEntity,
  findGeographicEntityById,
  findGeographicChildren,
  searchGeographicEntities,
  normalizeGeographicName,
} from '../../models/geographicEntity/geographicEntity.service.js';
import {
  createAddress,
  findAddressById,
  findAddressesNearby,
  updateAddress,
} from '../../models/address/address.service.js';
import {
  validateNewGeographicEntity,
  validateGeographicEntityUpdate,
  validateNewAddress,
  validateAddressUpdate,
} from '../../validations/geographic/geographicValidation.service.js';

const fail = (statusCode, message, code) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
};

const validId = (id, label = 'id') => {
  if (!mongoose.isValidObjectId(id)) throw fail(400, `Invalid ${label}.`, 'INVALID_OBJECT_ID');
};

const parseLimit = (value, fallback = 20, maximum = 100) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? Math.min(Math.max(parsed, 1), maximum) : fallback;
};

const ENTITY_CREATE_FIELDS = [
  'entityType', 'category', 'countryCode', 'parent', 'ancestors', 'level', 'names',
  'primaryName', 'sourceReferences', 'featureClass', 'featureCode',
  'population', 'elevation', 'timezone', 'location', 'geometry', 'isActive', 'isVerified', 'metadata',
];
const ADDRESS_FIELDS = [
  'country', 'administrativeArea', 'district', 'locality', 'neighborhood', 'street',
  'building', 'floor', 'unit', 'addressLine1', 'addressLine2', 'postalCode', 'landmark',
  'formattedAddress', 'location', 'createdBy', 'isVerified', 'isActive', 'metadata',
];

function pick(input, fields) {
  return Object.fromEntries(fields.filter((field) => Object.hasOwn(input, field)).map((field) => [field, input[field]]));
}

export async function searchEntities(req, res) {
  const { q, countryCode = 'LB', entityType, category } = req.query;
  const entityTypes = entityType ? String(entityType).split(',').map((item) => item.trim()).filter(Boolean) : undefined;
  const results = await searchGeographicEntities({
    query: typeof q === 'string' ? q : undefined,
    countryCode: typeof countryCode === 'string' ? countryCode : undefined,
    entityTypes,
    category: typeof category === 'string' ? category : undefined,
    limit: parseLimit(req.query.limit),
  });
  res.status(200).json({ success: true, count: results.length, data: results });
}

export async function getEntity(req, res) {
  validId(req.params.id, 'geographic entity id');
  const entity = await findGeographicEntityById(req.params.id, { populateParent: true, populateAncestors: true });
  if (!entity || !entity.isActive) throw fail(404, 'Geographic entity not found.', 'GEOGRAPHIC_ENTITY_NOT_FOUND');
  res.status(200).json({ success: true, data: entity });
}

export async function getEntityChildren(req, res) {
  validId(req.params.id, 'parent entity id');
  const parent = await GeographicEntity.findById(req.params.id).select('_id isActive').lean();
  if (!parent || !parent.isActive) throw fail(404, 'Parent geographic entity not found.', 'GEOGRAPHIC_ENTITY_NOT_FOUND');
  const children = await findGeographicChildren(req.params.id, {
    entityType: typeof req.query.entityType === 'string' ? req.query.entityType : undefined,
  });
  res.status(200).json({ success: true, count: children.length, data: children });
}

export async function createEntity(req, res) {
  const payload = pick(req.body ?? {}, ENTITY_CREATE_FIELDS);
  await validateNewGeographicEntity(payload);
  const entity = await createGeographicEntity(payload);
  res.status(201).json({ success: true, data: entity });
}

export async function patchEntity(req, res) {
  validId(req.params.id, 'geographic entity id');
  const updates = pick(req.body ?? {}, ENTITY_CREATE_FIELDS.filter((field) => !['sourceReferences'].includes(field)));
  if (Object.hasOwn(updates, 'primaryName')) {
    updates.normalizedName = normalizeGeographicName(updates.primaryName);
  }
  if (!Object.keys(updates).length) throw fail(400, 'No supported fields were supplied.', 'EMPTY_UPDATE');
  await validateGeographicEntityUpdate(req.params.id, updates);
  const entity = await GeographicEntity.findByIdAndUpdate(
    req.params.id,
    { $set: updates },
    { returnDocument: 'after', runValidators: true, context: 'query' },
  );
  if (!entity) throw fail(404, 'Geographic entity not found.', 'GEOGRAPHIC_ENTITY_NOT_FOUND');
  res.status(200).json({ success: true, data: entity });
}

export async function createAddressRecord(req, res) {
  const payload = pick(req.body ?? {}, ADDRESS_FIELDS);
  await validateNewAddress(payload);
  const address = await createAddress(payload);
  res.status(201).json({ success: true, data: address });
}

export async function getAddress(req, res) {
  validId(req.params.id, 'address id');
  const address = await findAddressById(req.params.id, { populate: true });
  if (!address || !address.isActive) throw fail(404, 'Address not found.', 'ADDRESS_NOT_FOUND');
  res.status(200).json({ success: true, data: address });
}

export async function patchAddress(req, res) {
  validId(req.params.id, 'address id');
  const updates = pick(req.body ?? {}, ADDRESS_FIELDS.filter((field) => field !== 'createdBy'));
  if (!Object.keys(updates).length) throw fail(400, 'No supported fields were supplied.', 'EMPTY_UPDATE');
  await validateAddressUpdate(req.params.id, updates);
  const address = await updateAddress(req.params.id, updates);
  if (!address) throw fail(404, 'Address not found.', 'ADDRESS_NOT_FOUND');
  res.status(200).json({ success: true, data: address });
}

export async function getNearbyAddresses(req, res) {
  const longitude = Number(req.query.longitude);
  const latitude = Number(req.query.latitude);
  const maxDistance = Number(req.query.maxDistance ?? 5000);
  if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180 || !Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
    throw fail(400, 'longitude and latitude must be valid coordinates.', 'INVALID_COORDINATES');
  }
  if (!Number.isFinite(maxDistance) || maxDistance < 1 || maxDistance > 50000) {
    throw fail(400, 'maxDistance must be between 1 and 50000 meters.', 'INVALID_MAX_DISTANCE');
  }
  const results = await findAddressesNearby({
    coordinates: [longitude, latitude],
    maxDistance,
    limit: parseLimit(req.query.limit),
  });
  res.status(200).json({ success: true, count: results.length, data: results });
}

export async function healthCheck(_req, res) {
  res.status(200).json({ success: true, module: 'geographic', status: 'available' });
}
