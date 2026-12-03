import GeographicEntity from '../../models/geographicEntity/geographicEntity.model.js';
import Address from '../../models/address/address.model.js';
import { normalizeGeographicName } from '../../models/geographicEntity/geographicEntity.service.js';
import {
  validateGeographicEntityInput,
  validateGeographicHierarchy,
  validateAddressInput,
  validateAddressGeography,
} from './geographicValidation.js';

export async function validateNewGeographicEntity(payload) {
  const normalizedPayload = {
    ...payload,
    normalizedName: normalizeGeographicName(payload.primaryName),
  };

  validateGeographicEntityInput(normalizedPayload);
  await validateGeographicHierarchy(normalizedPayload);
  return true;
}

export async function validateGeographicEntityUpdate(entityId, updates) {
  const current = await GeographicEntity.findById(entityId).lean();
  if (!current) {
    const error = new Error('Geographic entity not found.');
    error.statusCode = 404;
    error.code = 'GEOGRAPHIC_ENTITY_NOT_FOUND';
    throw error;
  }

  const merged = {
    ...current,
    ...updates,
    ...(Object.hasOwn(updates, 'primaryName') && !Object.hasOwn(updates, 'normalizedName')
      ? { normalizedName: normalizeGeographicName(updates.primaryName) }
      : {}),
    _id: current._id,
  };

  const parentChanged = Object.hasOwn(updates, 'parent') && String(updates.parent ?? '') !== String(current.parent ?? '');
  if (parentChanged) {
    const hasDescendants = await GeographicEntity.exists({ ancestors: current._id });
    if (hasDescendants) {
      const error = new Error('Cannot change the parent of an entity that already has descendants. Use a dedicated hierarchy migration.');
      error.statusCode = 409;
      error.code = 'GEOGRAPHIC_ENTITY_HAS_DESCENDANTS';
      throw error;
    }
  }

  validateGeographicEntityInput(merged);
  await validateGeographicHierarchy(merged, { currentId: current._id });
  return true;
}

export async function validateNewAddress(payload) {
  validateAddressInput(payload);
  await validateAddressGeography(payload);
  return true;
}

export async function validateAddressUpdate(addressId, updates) {
  const current = await Address.findById(addressId).lean();
  if (!current) {
    const error = new Error('Address not found.');
    error.statusCode = 404;
    error.code = 'ADDRESS_NOT_FOUND';
    throw error;
  }

  const merged = { ...current, ...updates, _id: current._id };
  validateAddressInput(merged);
  await validateAddressGeography(merged);
  return true;
}

export default {
  validateNewGeographicEntity,
  validateGeographicEntityUpdate,
  validateNewAddress,
  validateAddressUpdate,
};
