
import mongoose from "mongoose";

import Property from "../../models/property/property.model.js";
import PropertyCategory from "../../models/property/propertyCategory.model.js";
import PropertyClassification from "../../models/property/propertyClassification.model.js";
import PropertyAmenity from "../../models/property/propertyAmenity.model.js";
import Address from "../../models/address/address.model.js";

import {
  AppError,
  NotFound,
} from "../../../middlewares/errorHandling/appError.js";

// -------------------------------------
// Configuration
// الإعدادات
// -------------------------------------

const PROPERTY_FIELDS = [
  "title",
  "category_id",
  "classification_id",
  "description",
  "currentAvailability",
  "availableFrom",
  "address",
  "purposes",
  "specifications",
  "amenities",
];

// -------------------------------------
// Helpers
// الدوال المساعدة
// -------------------------------------

function isPlainObject(value) {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    !(value instanceof Date) &&
    !(value instanceof mongoose.Types.ObjectId)
  );
}

function normalizeId(value) {
  if (value == null || value === "") {
    return null;
  }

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

function assertObjectData(data, message = "Property data must be an object.") {
  if (!isPlainObject(data)) {
    throw new AppError(
      400,
      message,
      "INVALID_PROPERTY_DATA",
    );
  }
}

function assertAllowedFields(data) {
  const unknownFields = Object.keys(data).filter(
    (field) => !PROPERTY_FIELDS.includes(field),
  );

  if (unknownFields.length > 0) {
    throw new AppError(
      400,
      "Property contains unsupported fields.",
      "INVALID_PROPERTY_FIELDS",
      { fields: unknownFields },
    );
  }
}

function normalizeIdArray(values, field) {
  if (!Array.isArray(values)) {
    throw new AppError(
      400,
      `${field} must be an array.`,
      "INVALID_PROPERTY_ARRAY",
      { field },
    );
  }

  const normalizedIds = values.map((value) =>
    assertValidObjectId(value, field),
  );

  if (normalizedIds.some((id) => id === null)) {
    throw new AppError(
      400,
      `${field} cannot contain empty references.`,
      "INVALID_REFERENCE",
      { field },
    );
  }

  if (new Set(normalizedIds).size !== normalizedIds.length) {
    throw new AppError(
      400,
      `Duplicate ${field} references are not allowed.`,
      "DUPLICATE_REFERENCE",
      { field },
    );
  }

  return normalizedIds;
}

function hasChanged(currentValue, nextValue) {
  return normalizeId(currentValue) !== normalizeId(nextValue);
}

// -------------------------------------
// Reference Validation
// التحقق من المراجع
// -------------------------------------

async function findActiveCategory(categoryId) {
  const category = await PropertyCategory.findById(categoryId);

  if (!category) {
    throw NotFound("Property category was not found.");
  }

  if (!category.is_active) {
    throw new AppError(
      400,
      "The selected property category is inactive.",
      "INACTIVE_REFERENCE",
      { field: "category_id", id: categoryId },
    );
  }

  return category;
}

async function findActiveClassification(classificationId) {
  const classification =
    await PropertyClassification.findById(classificationId);

  if (!classification) {
    throw NotFound("Property classification was not found.");
  }

  if (!classification.is_active) {
    throw new AppError(
      400,
      "The selected property classification is inactive.",
      "INACTIVE_REFERENCE",
      { field: "classification_id", id: classificationId },
    );
  }

  return classification;
}

async function validateCategoryAndClassification(data) {
  const categoryId = assertValidObjectId(
    data.category_id,
    "category_id",
  );

  const classificationId = assertValidObjectId(
    data.classification_id,
    "classification_id",
  );

  if (!categoryId) {
    throw new AppError(
      400,
      "A property category is required.",
      "INVALID_REFERENCE",
      { field: "category_id" },
    );
  }

  if (!classificationId) {
    throw new AppError(
      400,
      "A property classification is required.",
      "INVALID_REFERENCE",
      { field: "classification_id" },
    );
  }

  const [category, classification] = await Promise.all([
    findActiveCategory(categoryId),
    findActiveClassification(classificationId),
  ]);

  const actualCategoryId = normalizeId(classification.category_id);

  if (actualCategoryId !== categoryId) {
    throw new AppError(
      400,
      "Property classification does not belong to the selected category.",
      "PROPERTY_CLASSIFICATION_MISMATCH",
      {
        category_id: categoryId,
        classification_id: classificationId,
        actual_category_id: actualCategoryId,
      },
    );
  }

  return { category, classification };
}

async function validateAmenities(amenityIds) {
  if (amenityIds.length === 0) {
    return;
  }

  const amenities = await PropertyAmenity.find({
    _id: { $in: amenityIds },
  });

  const foundIds = new Set(
    amenities.map((amenity) => normalizeId(amenity._id)),
  );

  const missingIds = amenityIds.filter((id) => !foundIds.has(id));

  if (missingIds.length > 0) {
    throw NotFound("One or more property amenities were not found.");
  }

  const inactiveIds = amenities
    .filter((amenity) => !amenity.is_active)
    .map((amenity) => normalizeId(amenity._id));

  if (inactiveIds.length > 0) {
    throw new AppError(
      400,
      "One or more selected property amenities are inactive.",
      "INACTIVE_REFERENCE",
      {
        field: "amenities",
        ids: inactiveIds,
      },
    );
  }
}

async function validateAddressReference(addressId) {
  const id = assertValidObjectId(addressId, "address");

  if (!id) {
    return null;
  }

  const address = await Address.findById(id);

  if (!address) {
    throw NotFound("Property address was not found.");
  }

  return address;
}

// -------------------------------------
// Property Creation
// إنشاء العقار
// -------------------------------------

export async function createProperty(data = {}) {
  assertObjectData(data);

  assertAllowedFields(data);

  const normalizedData = { ...data };

  await validateCategoryAndClassification(normalizedData);

  const amenityIds = normalizeIdArray(
    normalizedData.amenities ?? [],
    "amenities",
  );

  await validateAmenities(amenityIds);

  if (normalizedData.address != null) {
    normalizedData.address = assertValidObjectId(
      normalizedData.address,
      "address",
    );

    await validateAddressReference(normalizedData.address);
  }

  normalizedData.amenities = amenityIds;

  const property = new Property(normalizedData);

  return property.save();
}

// -------------------------------------
// Property Update
// تحديث العقار
// -------------------------------------

export async function updateProperty(propertyId, updates = {}) {
  const id = assertValidObjectId(propertyId, "property");

  if (!id) {
    throw new AppError(
      400,
      "A valid property ID is required.",
      "INVALID_PROPERTY_ID",
    );
  }

  assertObjectData(
    updates,
    "Property updates must be an object.",
  );

  assertAllowedFields(updates);

  const property = await Property.findById(id);

  if (!property) {
    throw NotFound("Property was not found.");
  }

  const mergedData = {};

  for (const field of PROPERTY_FIELDS) {
    mergedData[field] = property[field];
  }

  Object.assign(mergedData, updates);

  const categoryChanged =
    Object.hasOwn(updates, "category_id") &&
    hasChanged(property.category_id, updates.category_id);

  const classificationChanged =
    Object.hasOwn(updates, "classification_id") &&
    hasChanged(property.classification_id, updates.classification_id);

  // Validate taxonomy only when one of its references changes.
  if (categoryChanged || classificationChanged) {
    await validateCategoryAndClassification(mergedData);
  }

  // Validate only newly added amenities.
  // Existing inactive amenities remain valid historical references.
  if (Object.hasOwn(updates, "amenities")) {
    const currentAmenityIds = normalizeIdArray(
      property.amenities.map(normalizeId),
      "amenities",
    );

    const nextAmenityIds = normalizeIdArray(
      updates.amenities,
      "amenities",
    );

    const currentIdsSet = new Set(currentAmenityIds);

    const newlyAddedIds = nextAmenityIds.filter(
      (amenityId) => !currentIdsSet.has(amenityId),
    );

    await validateAmenities(newlyAddedIds);

    mergedData.amenities = nextAmenityIds;
  }

  if (
    Object.hasOwn(updates, "address") &&
    updates.address != null
  ) {
    mergedData.address = assertValidObjectId(
      updates.address,
      "address",
    );

    await validateAddressReference(mergedData.address);
  }

  property.set(updates);

  return property.save();
}

// -------------------------------------
// Property Retrieval
// استرجاع العقار
// -------------------------------------


export async function getPropertyById(propertyId, { session } = {}) {
  const id = assertValidObjectId(propertyId, "property");

  if (!id) {
    throw new AppError(
      400,
      "Invalid property reference.",
      "INVALID_REFERENCE",
      { field: "property" },
    );
  }

  if (session !== undefined && session !== null) {
    if (typeof session.inTransaction !== "function") {
      throw new AppError(
        400,
        "A valid MongoDB transaction session is required.",
        "TRANSACTION_SESSION_REQUIRED",
      );
    }

    if (!session.inTransaction()) {
      throw new AppError(
        409,
        "Property lookup must run inside an active transaction.",
        "TRANSACTION_NOT_ACTIVE",
      );
    }
  }

  let query = Property.findById(id);

  if (session) {
    query = query.session(session);
  }

  const property = await query;

  if (!property) {
    throw NotFound("Property not found.");
  }

  return property;
}


// -------------------------------------
// Property Listing
// قائمة العقارات
// -------------------------------------

export async function getProperties(filter = {}) {
  assertObjectData(
    filter,
    "Property filter must be an object.",
  );

  const allowedFilters = [
    "category_id",
    "classification_id",
    "currentAvailability",
  ];

  const unknownFields = Object.keys(filter).filter(
    (field) => !allowedFilters.includes(field),
  );

  if (unknownFields.length > 0) {
    throw new AppError(
      400,
      "Property filter contains unsupported fields.",
      "INVALID_PROPERTY_FILTER",
      { fields: unknownFields },
    );
  }

  const query = {};

  for (const field of allowedFilters) {
    if (Object.hasOwn(filter, field)) {
      if (field === "category_id" || field === "classification_id") {
        query[field] = assertValidObjectId(filter[field], field);
      } else {
        query[field] = filter[field];
      }
    }
  }

  return Property.find(query).sort({ createdAt: -1 });
}

// -------------------------------------
// Property Deletion
// حذف العقار
// -------------------------------------

export async function deleteProperty(propertyId) {
  const id = assertValidObjectId(propertyId, "property");

  if (!id) {
    throw new AppError(
      400,
      "A valid property ID is required.",
      "INVALID_PROPERTY_ID",
    );
  }

  const property = await Property.findById(id);

  if (!property) {
    throw NotFound("Property was not found.");
  }

  await property.deleteOne();

  return property;
}

// -------------------------------------
// Exports
// -------------------------------------

export default {
  createProperty,
  updateProperty,
  getPropertyById,
  getProperties,
  deleteProperty,
};
