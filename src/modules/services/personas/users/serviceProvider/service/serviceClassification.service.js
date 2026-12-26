
import mongoose from "mongoose";

import Service from "../../../../../models/personas/users/serviceProvider/service/service.model.js";
import ServiceCategory from "../../../../../models/personas/users/serviceProvider/service/serviceCategory.model.js";
import ServiceClassification from "../../../../../models/personas/users/serviceProvider/service/serviceClassification.model.js";

import {
  AppError,
  NotFound,
} from "../../../../../../middlewares/errorHandling/appError.js";

const CREATE_FIELDS = [
  "category_id",
  "name",
  "slug",
  "description",
  "is_active",
  "sort_order",
];

const UPDATE_FIELDS = CREATE_FIELDS.filter(
  (field) => field !== "category_id",
);

function normalizeId(value) {
  if (value == null || value === "") {
    return null;
  }

  return String(value._id ?? value);
}

function normalizeSlug(value) {
  if (typeof value !== "string") {
    return value;
  }

  return value.trim().toLowerCase();
}

function assertValidObjectId(value, field) {
  const id = normalizeId(value);

  if (!id || !mongoose.isValidObjectId(id)) {
    throw new AppError(
      400,
      `A valid ${field} reference is required.`,
      "INVALID_REFERENCE",
      { field },
    );
  }

  return id;
}

function assertObjectData(data, message) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new AppError(
      400,
      message,
      "INVALID_SERVICE_CLASSIFICATION_DATA",
    );
  }
}

function assertAllowedFields(data, allowedFields) {
  const unknownFields = Object.keys(data).filter(
    (field) => !allowedFields.includes(field),
  );

  if (unknownFields.length > 0) {
    throw new AppError(
      400,
      "The service classification contains unsupported fields.",
      "INVALID_SERVICE_CLASSIFICATION_FIELDS",
      { fields: unknownFields },
    );
  }
}

async function findCategory(categoryId, { requireActive = true } = {}) {
  const id = assertValidObjectId(categoryId, "category_id");

  const category = await ServiceCategory.findById(id);

  if (!category) {
    throw NotFound("Service category was not found.");
  }

  if (requireActive && !category.is_active) {
    throw new AppError(
      400,
      "The selected service category is inactive.",
      "INACTIVE_SERVICE_CATEGORY",
      { category_id: id },
    );
  }

  return category;
}

async function assertUniqueSlug(categoryId, slug, excludedId = null) {
  const normalizedSlug = normalizeSlug(slug);

  if (typeof normalizedSlug !== "string" || !normalizedSlug) {
    return;
  }

  const filter = {
    category_id: categoryId,
    slug: normalizedSlug,
  };

  if (excludedId) {
    filter._id = { $ne: excludedId };
  }

  const existingClassification =
    await ServiceClassification.findOne(filter).select("_id");

  if (existingClassification) {
    throw new AppError(
      409,
      "A service classification with this slug already exists in the selected category.",
      "DUPLICATE_SERVICE_CLASSIFICATION_SLUG",
      {
        category_id: categoryId,
        slug: normalizedSlug,
      },
    );
  }
}

function handleDuplicateKeyError(error, categoryId, slug) {
  if (error?.code !== 11000) {
    throw error;
  }

  throw new AppError(
    409,
    "A service classification with this slug already exists in the selected category.",
    "DUPLICATE_SERVICE_CLASSIFICATION_SLUG",
    {
      category_id: normalizeId(categoryId),
      slug: normalizeSlug(slug),
    },
  );
}

async function validateClassificationData(data) {
  const category = await findCategory(data.category_id);

  return {
    category_id: category._id,
  };
}

/**
 * Creates a service classification under an active category.
 */
export async function createServiceClassification(data = {}) {
  assertObjectData(
    data,
    "Service classification data must be an object.",
  );

  assertAllowedFields(data, CREATE_FIELDS);

  const validatedData = await validateClassificationData(data);

  await assertUniqueSlug(validatedData.category_id, data.slug);

  const classification = new ServiceClassification({
    ...data,
    category_id: validatedData.category_id,
    slug: normalizeSlug(data.slug),
  });

  try {
    return await classification.save();
  } catch (error) {
    handleDuplicateKeyError(
      error,
      validatedData.category_id,
      data.slug,
    );
  }
}

/**
 * Updates an existing service classification.
 *
 * The category_id cannot be changed.
 * Validation is performed against the merged classification data.
 */
export async function updateServiceClassification(
  classificationId,
  updates = {},
) {
  const id = assertValidObjectId(
    classificationId,
    "service_classification",
  );

  assertObjectData(
    updates,
    "Service classification updates must be an object.",
  );

  assertAllowedFields(updates, UPDATE_FIELDS);

  const classification =
    await ServiceClassification.findById(id);

  if (!classification) {
    throw NotFound("Service classification was not found.");
  }

  const mergedData = {
    category_id: classification.category_id,
    name: classification.name?.toObject
      ? classification.name.toObject()
      : classification.name,
    slug: classification.slug,
    description: classification.description?.toObject
      ? classification.description.toObject()
      : classification.description,
    is_active: classification.is_active,
    sort_order: classification.sort_order,
  };

  Object.assign(mergedData, updates);

  const validatedData =
    await validateClassificationData(mergedData);

  await assertUniqueSlug(
    validatedData.category_id,
    mergedData.slug,
    classification._id,
  );

  classification.set({
    ...updates,
    slug: normalizeSlug(mergedData.slug),
  });

  try {
    return await classification.save();
  } catch (error) {
    handleDuplicateKeyError(
      error,
      validatedData.category_id,
      mergedData.slug,
    );
  }
}

/**
 * Deletes a service classification only when no services reference it.
 */
export async function deleteServiceClassification(classificationId) {
  const id = assertValidObjectId(
    classificationId,
    "service_classification",
  );

  const classification =
    await ServiceClassification.findById(id);

  if (!classification) {
    throw NotFound("Service classification was not found.");
  }

  const hasServices = await Service.exists({
    service_classification_id: classification._id,
  });

  if (hasServices) {
    throw new AppError(
      409,
      "This service classification cannot be deleted because services are using it.",
      "SERVICE_CLASSIFICATION_IN_USE",
      {
        classification_id: classification._id,
      },
    );
  }

  await classification.deleteOne();

  return classification;
}

/**
 * Retrieves a service classification by its ID.
 */
export async function getServiceClassificationById(classificationId) {
  const id = assertValidObjectId(
    classificationId,
    "service_classification",
  );

  const classification =
    await ServiceClassification.findById(id);

  if (!classification) {
    throw NotFound("Service classification was not found.");
  }

  return classification;
}

/**
 * Retrieves all classifications belonging to a category.
 *
 * Inactive categories can still be queried by administrative workflows.
 * Results include active and inactive classifications.
 */
export async function getServiceClassificationsByCategory(categoryId) {
  const category = await findCategory(categoryId, {
    requireActive: false,
  });

  return ServiceClassification.find({
    category_id: category._id,
  }).sort({
    sort_order: 1,
    createdAt: -1,
  });
}

export default {
  createServiceClassification,
  updateServiceClassification,
  deleteServiceClassification,
  getServiceClassificationById,
  getServiceClassificationsByCategory,
};
