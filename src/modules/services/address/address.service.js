import mongoose from "mongoose";

import Address from "../../models/address/address.model.js";
import Building from "../../models/address/building.model.js";
import City from "../../models/address/city.model.js";
import Country from "../../models/address/country.model.js";
import Region from "../../models/address/region.model.js";
import Street from "../../models/address/street.model.js";

import {
  AppError,
  NotFound,
} from "../../../middlewares/errorHandling/appError.js";

const ADDRESS_FIELDS = [
  "country",
  "city",
  "region",
  "street",
  "building",
  "floor",
  "additionalDetails",
  "location",
];

const HIERARCHY = [
  {
    field: "city",
    parentField: "country",
    Model: City,
    parentReference: "country",
    label: "City",
  },
  {
    field: "region",
    parentField: "city",
    Model: Region,
    parentReference: "city",
    label: "Region",
  },
  {
    field: "street",
    parentField: "region",
    Model: Street,
    parentReference: "region",
    label: "Street",
  },
  {
    field: "building",
    parentField: "street",
    Model: Building,
    parentReference: "street",
    label: "Building",
  },
];

function normalizeId(value) {
  if (value == null || value === "") {
    return null;
  }

  // Supports both ObjectId values and populated documents.
  return String(value._id ?? value);
}

function assertValidObjectId(value, field) {
  const id = normalizeId(value);

  if (id === null) {
    return null;
  }

  if (!mongoose.isValidObjectId(id)) {
    throw new AppError(
      400,
      `Invalid ${field} reference.`,
      "INVALID_REFERENCE",
      { field },
    );
  }

  return id;
}

function assertAllowedFields(data) {
  const unknownFields = Object.keys(data).filter(
    (field) => !ADDRESS_FIELDS.includes(field),
  );

  if (unknownFields.length > 0) {
    throw new AppError(
      400,
      "The address contains unsupported fields.",
      "INVALID_ADDRESS_FIELDS",
      { fields: unknownFields },
    );
  }
}

function assertRequiredParents(data) {
  for (const { field, parentField, label } of HIERARCHY) {
    if (data[field] && !data[parentField]) {
      throw new AppError(
        400,
        `${parentField} is required when ${field} is provided.`,
        "INVALID_ADDRESS_HIERARCHY",
        { field, requiredField: parentField, label },
      );
    }
  }
}

async function findActiveRecord(Model, id, field) {
  const record = await Model.findById(id);

  if (!record) {
    throw NotFound(`Referenced ${field} was not found.`);
  }

  if (!record.isActive) {
    throw new AppError(
      400,
      `The referenced ${field} is inactive.`,
      "INACTIVE_REFERENCE",
      { field, id },
    );
  }

  return record;
}

/**
 * Validates that all selected geographic references:
 * - Have valid ObjectId values.
 * - Exist in the database.
 * - Are active.
 * - Belong to the selected parent record.
 */
async function validateAddressReferences(data) {
  assertRequiredParents(data);

  const ids = {};

  for (const field of ["country", "city", "region", "street", "building"]) {
    ids[field] = assertValidObjectId(data[field], field);
  }

  const records = {};

  if (ids.country) {
    records.country = await findActiveRecord(Country, ids.country, "country");
  }

  for (const item of HIERARCHY) {
    const { field, parentField, Model, parentReference, label } = item;

    if (!ids[field]) {
      continue;
    }

    records[field] = await findActiveRecord(
      Model,
      ids[field],
      label.toLowerCase(),
    );

    const actualParentId = normalizeId(records[field][parentReference]);

    const expectedParentId = ids[parentField];

    if (actualParentId !== expectedParentId) {
      throw new AppError(
        400,
        `${label} does not belong to the selected ${parentField}.`,
        "ADDRESS_HIERARCHY_MISMATCH",
        {
          field,
          parentField,
          referenceId: ids[field],
          expectedParentId,
          actualParentId,
        },
      );
    }
  }

  return ids;
}

/**
 * Validates geographic service scope.
 *
 * Supported area types:
 * - city: The entire city.
 * - region: A specific region within a city.
 *
 * Rules:
 * - Every selected area must exist and be active.
 * - A region must belong to an active city.
 * - Duplicate areas are not allowed.
 * - A city cannot be selected together with one of its regions.
 * - Multiple regions belonging to the same city are allowed.
 */
export async function validateServiceScope(serviceScope = []) {
  if (!Array.isArray(serviceScope)) {
    throw new AppError(
      400,
      "Service scope must be an array.",
      "INVALID_SERVICE_SCOPE",
    );
  }

  const normalizedScope = [];
  const selectedAreas = new Set();
  const selectedCities = new Set();
  const selectedRegions = [];

  for (const area of serviceScope) {
    if (!area || typeof area !== "object" || Array.isArray(area)) {
      throw new AppError(
        400,
        "Each service scope item must be an object.",
        "INVALID_SERVICE_SCOPE",
      );
    }

    const { area_type, area_id } = area;

    const allowedFields = ["area_type", "area_id"];

    const unknownFields = Object.keys(area).filter(
      (field) => !allowedFields.includes(field),
    );

    if (unknownFields.length > 0) {
      throw new AppError(
        400,
        "Service scope contains unsupported fields.",
        "INVALID_SERVICE_SCOPE_FIELDS",
        { fields: unknownFields },
      );
    }

    if (!["city", "region"].includes(area_type)) {
      throw new AppError(
        400,
        "Service scope area_type must be city or region.",
        "INVALID_SERVICE_SCOPE_TYPE",
        { area_type },
      );
    }

    const id = assertValidObjectId(area_id, "area_id");

    if (!id) {
      throw new AppError(
        400,
        "A valid area_id is required.",
        "INVALID_SERVICE_SCOPE_ID",
        { area_type },
      );
    }

    const areaKey = `${area_type}:${id}`;

    if (selectedAreas.has(areaKey)) {
      throw new AppError(
        400,
        "Duplicate service scope areas are not allowed.",
        "DUPLICATE_SERVICE_SCOPE",
        { area_type, area_id: id },
      );
    }

    selectedAreas.add(areaKey);

    if (area_type === "city") {
      await findActiveRecord(City, id, "city");

      selectedCities.add(id);

      normalizedScope.push({
        area_type,
        area_id: id,
      });

      continue;
    }

    const region = await findActiveRecord(Region, id, "region");

    const cityId = assertValidObjectId(region.city, "region.city");

    if (!cityId) {
      throw new AppError(
        400,
        "The selected region has no valid parent city.",
        "INVALID_REGION_PARENT",
        { region_id: id },
      );
    }

    await findActiveRecord(City, cityId, "city");

    selectedRegions.push({
      regionId: id,
      cityId,
    });

    normalizedScope.push({
      area_type,
      area_id: id,
    });
  }

  for (const region of selectedRegions) {
    if (selectedCities.has(region.cityId)) {
      throw new AppError(
        400,
        "A city cannot be selected together with one of its regions.",
        "OVERLAPPING_SERVICE_SCOPE",
        {
          city_id: region.cityId,
          region_id: region.regionId,
        },
      );
    }
  }

  return normalizedScope;
}

/**
 * Creates an address after validating its geographic references.
 */
export async function createAddress(data = {}) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new AppError(
      400,
      "Address data must be an object.",
      "INVALID_ADDRESS_DATA",
    );
  }

  assertAllowedFields(data);

  const normalizedData = { ...data };

  await validateAddressReferences(normalizedData);

  const address = new Address(normalizedData);

  return address.save();
}

/**
 * Updates an existing address.
 *
 * Validation is performed against the merged result of the current
 * address and the supplied changes, not against the partial changes alone.
 */
export async function updateAddress(addressId, updates = {}) {
  const id = assertValidObjectId(addressId, "address");

  if (!id) {
    throw new AppError(
      400,
      "A valid address ID is required.",
      "INVALID_ADDRESS_ID",
    );
  }

  if (!updates || typeof updates !== "object" || Array.isArray(updates)) {
    throw new AppError(
      400,
      "Address updates must be an object.",
      "INVALID_ADDRESS_DATA",
    );
  }

  assertAllowedFields(updates);

  const address = await Address.findById(id);

  if (!address) {
    throw NotFound("Address was not found.");
  }

  const mergedData = {};

  for (const field of ADDRESS_FIELDS) {
    mergedData[field] = address[field];
  }

  Object.assign(mergedData, updates);

  await validateAddressReferences(mergedData);

  address.set(updates);

  return address.save();
}

export default {
  createAddress,
  updateAddress,
  validateServiceScope,
};
