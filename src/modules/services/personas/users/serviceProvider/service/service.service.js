import mongoose from "mongoose";

import Service from "../../../../../models/personas/users/serviceProvider/service/service.model.js";
import ServiceCategory from "../../../../../models/personas/users/serviceProvider/service/serviceCategory.model.js";
import ServiceClassification from "../../../../../models/personas/users/serviceProvider/service/serviceClassification.model.js";
import ServiceProviderProfile from "../../../../../models/personas/users/serviceProvider/serviceProvider.model.js";

import { validateServiceScope } from "../../../../address/address.service.js";

import {
  AppError,
  NotFound,
} from "../../../../../../middlewares/errorHandling/appError.js";

const CREATE_FIELDS = [
  "service_provider_profile_id",
  "service_title",
  "service_category_id",
  "service_classification_id",
  "service_description",
  "service_mode",
  "service_scope",
  "service_starting_price",
  "payment_currency",
  "payment_methods",
];

const UPDATE_FIELDS = CREATE_FIELDS.filter(
  (field) => field !== "service_provider_profile_id",
);

function normalizeId(value) {
  if (value == null || value === "") {
    return null;
  }

  return String(value._id ?? value);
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
    throw new AppError(400, message, "INVALID_SERVICE_DATA");
  }
}

function assertAllowedFields(data, allowedFields) {
  const unknownFields = Object.keys(data).filter(
    (field) => !allowedFields.includes(field),
  );

  if (unknownFields.length > 0) {
    throw new AppError(
      400,
      "The service contains unsupported fields.",
      "INVALID_SERVICE_FIELDS",
      { fields: unknownFields },
    );
  }
}

async function findServiceProvider(profileId) {
  const id = assertValidObjectId(profileId, "service_provider_profile_id");

  const profile = await ServiceProviderProfile.findById(id);

  if (!profile) {
    throw NotFound("Service provider profile was not found.");
  }

  return profile;
}

/**
 * Validates the selected category and classification.
 *
 * Active status is required when creating a service or when the
 * category/classification selection has actually changed.
 *
 * Existing inactive references are allowed to remain unchanged
 * during updates to unrelated service fields.
 */
async function validateCategoryAndClassification(
  data,
  { requireActive = true } = {},
) {
  const categoryId = assertValidObjectId(
    data.service_category_id,
    "service_category_id",
  );

  const classificationId = assertValidObjectId(
    data.service_classification_id,
    "service_classification_id",
  );

  const category = await ServiceCategory.findById(categoryId);

  if (!category) {
    throw NotFound("Service category was not found.");
  }

  if (requireActive && !category.is_active) {
    throw new AppError(
      400,
      "The selected service category is inactive.",
      "INACTIVE_SERVICE_CATEGORY",
      { category_id: categoryId },
    );
  }

  const classification = await ServiceClassification.findById(classificationId);

  if (!classification) {
    throw NotFound("Service classification was not found.");
  }

  if (requireActive && !classification.is_active) {
    throw new AppError(
      400,
      "The selected service classification is inactive.",
      "INACTIVE_SERVICE_CLASSIFICATION",
      { classification_id: classificationId },
    );
  }

  const classificationCategoryId = normalizeId(classification.category_id);

  if (classificationCategoryId !== categoryId) {
    throw new AppError(
      400,
      "The selected classification does not belong to the selected category.",
      "SERVICE_CLASSIFICATION_CATEGORY_MISMATCH",
      {
        category_id: categoryId,
        classification_id: classificationId,
        actual_category_id: classificationCategoryId,
      },
    );
  }

  return {
    category_id: categoryId,
    classification_id: classificationId,
  };
}

/**
 * Validates references and business rules before saving a service.
 */
async function validateServiceData(
  data,
  { requireActiveCategories = true } = {},
) {
  await findServiceProvider(data.service_provider_profile_id);

  const references = await validateCategoryAndClassification(data, {
    requireActive: requireActiveCategories,
  });

  const normalizedScope = await validateServiceScope(data.service_scope ?? []);

  return {
    ...references,
    service_scope: normalizedScope,
  };
}

/**
 * Creates a service after validating its references and business rules.
 */
export async function createService(data = {}) {
  assertObjectData(data, "Service data must be an object.");

  assertAllowedFields(data, CREATE_FIELDS);

  const normalizedData = { ...data };

  const validatedData = await validateServiceData(normalizedData);

  const service = new Service({
    ...normalizedData,
    service_category_id: validatedData.category_id,
    service_classification_id: validatedData.classification_id,
    service_scope: validatedData.service_scope,
  });

  return service.save();
}

/**
 * Updates an existing service.
 *
 * Validation is performed against the merged result of the current
 * service and the supplied changes.
 *
 * The service provider profile cannot be changed.
 *
 * Existing inactive category/classification references may remain
 * unchanged when updating unrelated service fields.
 */
export async function updateService(serviceId, updates = {}) {
  const id = assertValidObjectId(serviceId, "service");

  assertObjectData(updates, "Service updates must be an object.");

  assertAllowedFields(updates, UPDATE_FIELDS);

  const service = await Service.findById(id);

  if (!service) {
    throw NotFound("Service was not found.");
  }

  const mergedData = {};

  for (const field of CREATE_FIELDS) {
    if (field === "service_scope") {
      mergedData[field] = (service[field] ?? []).map((area) => ({
        area_type: area.area_type,
        area_id: area.area_id,
      }));
    } else {
      mergedData[field] = service[field];
    }
  }

  Object.assign(mergedData, updates);

  const categoryChanged =
    normalizeId(mergedData.service_category_id) !==
    normalizeId(service.service_category_id);

  const classificationChanged =
    normalizeId(mergedData.service_classification_id) !==
    normalizeId(service.service_classification_id);

  const requireActiveCategories = categoryChanged || classificationChanged;

  const validatedData = await validateServiceData(mergedData, {
    requireActiveCategories,
  });

  service.set({
    ...updates,
    service_category_id: validatedData.category_id,
    service_classification_id: validatedData.classification_id,
    service_scope: validatedData.service_scope,
  });

  return service.save();
}

/**
 * Deletes an existing service.
 */
export async function deleteService(serviceId) {
  const id = assertValidObjectId(serviceId, "service");

  const service = await Service.findById(id);

  if (!service) {
    throw NotFound("Service was not found.");
  }

  await service.deleteOne();

  return service;
}

/**
 * Retrieves a service by its ID.
 */
export async function getServiceById(serviceId) {
  const id = assertValidObjectId(serviceId, "service");

  const service = await Service.findById(id);

  if (!service) {
    throw NotFound("Service was not found.");
  }

  return service;
}

/**
 * Retrieves all services belonging to a service provider profile.
 */
export async function getServicesByProvider(profileId) {
  const profile = await findServiceProvider(profileId);

  return Service.find({
    service_provider_profile_id: profile._id,
  }).sort({ createdAt: -1 });
}

export default {
  createService,
  updateService,
  deleteService,
  getServiceById,
  getServicesByProvider,
};

/*
مسؤوليات service.service.js
سنبدأ بدالة مستقلة للتحقق من المراجع قبل حفظ الخدمة:
التحقق	النموذج	الشرط
مقدم الخدمة	ServiceProviderProfile	موجود
التصنيف الرئيسي	ServiceCategory	موجود ونشط
التصنيف الفرعي	ServiceClassification	موجود ونشط
العلاقة بين التصنيفين	Classification	يتبع التصنيف الرئيسي المحدد
المدينة	City	موجودة ونشطة
المنطقة	Region	موجودة ونشطة
المدينة التابعة للمنطقة	City	موجودة ونشطة

وسنضيف قاعدة النطاق الجغرافي التي اتفقنا عليها:
- اختيار مدينة يعني تغطية جميع مناطقها.
- يمكن اختيار عدة مناطق من المدينة نفسها.
- لا يجوز اختيار المدينة نفسها مع إحدى مناطقها في النطاق ذاته.
- لا يجوز استخدام منطقة معطّلة أو تابعة لمدينة معطّلة.
*/
