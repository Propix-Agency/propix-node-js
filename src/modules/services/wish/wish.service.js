import mongoose from "mongoose";

import Wish, {
  WISH_SERVICE_MODES,
  WISH_STATUSES,
  WISH_TYPES,
} from "../../models/wish/wish.model.js";

import User from "../../models/personas/users/user/user.model.js";

import PropertyAmenity from "../../models/property/propertyAmenity.model.js";
import PropertyCategory from "../../models/property/propertyCategory.model.js";
import PropertyClassification from "../../models/property/propertyClassification.model.js";

import ServiceCategory from "../../models/personas/users/serviceProvider/service/serviceCategory.model.js";
import ServiceClassification from "../../models/personas/users/serviceProvider/service/serviceClassification.model.js";

import { validateServiceScope } from "../address/address.service.js";

import {
  AppError,
  NotFound,
} from "../../../middlewares/errorHandling/appError.js";

// -------------------------------------
// Constants
// الثوابت
// -------------------------------------

const CREATE_FIELDS = [
  "wish_type",
  "title",
  "description",
  "category_id",
  "classification_id",
  "budget",
  "location",
  "purposes",
  "amenities",
  "specifications",
  "service_mode",
];

const UPDATE_FIELDS = [
  "title",
  "description",
  "category_id",
  "classification_id",
  "budget",
  "location",
  "purposes",
  "amenities",
  "specifications",
  "service_mode",
];

const OWNER_FILTER_FIELDS = [
  "status",
  "wish_type",
  "category_id",
  "classification_id",
  "service_mode",
];

const PUBLIC_FILTER_FIELDS = [
  "wish_type",
  "category_id",
  "classification_id",
  "service_mode",
];

const STATUS_TRANSITIONS = Object.freeze({
  active: ["paused", "fulfilled", "cancelled"],
  paused: ["active", "fulfilled", "cancelled"],
  fulfilled: [],
  expired: [],
  cancelled: [],
});

// -------------------------------------
// Validation Helpers
// أدوات التحقق
// -------------------------------------

function assertPlainObject(value, field) {
  const isPlainObject =
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype ||
      Object.getPrototypeOf(value) === null);

  if (!isPlainObject) {
    const errorCodes = {
      "Wish data": "INVALID_WISH_DATA",
      "Wish updates": "INVALID_WISH_DATA",
      Filter: "INVALID_FILTER",
    };

    throw new AppError(
      400,
      `Invalid ${field}.`,
      errorCodes[field] ?? "INVALID_INPUT",
    );
  }
}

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
      `Invalid ${field} reference.`,
      "INVALID_REFERENCE",
      { field },
    );
  }

  return id;
}

function sameId(first, second) {
  return normalizeId(first) === normalizeId(second);
}

function assertAllowedFields(data, allowedFields) {
  const unknownFields = Object.keys(data).filter(
    (field) => !allowedFields.includes(field),
  );

  if (unknownFields.length > 0) {
    throw new AppError(
      400,
      "The wish contains unsupported fields.",
      "INVALID_WISH_FIELDS",
      { fields: unknownFields },
    );
  }
}

function assertValidWishType(wishType) {
  if (!WISH_TYPES.includes(wishType)) {
    throw new AppError(400, "Invalid wish type.", "INVALID_WISH_TYPE", {
      wish_type: wishType,
    });
  }
}

function assertValidStatus(status) {
  if (!WISH_STATUSES.includes(status)) {
    throw new AppError(400, "Invalid wish status.", "INVALID_WISH_STATUS", {
      status,
    });
  }
}

async function findUser(userId) {
  const id = assertValidObjectId(userId, "user");

  const user = await User.findById(id);

  if (!user) {
    throw NotFound("User was not found.");
  }

  return user;
}

function getTaxonomyModels(wishType) {
  if (wishType === "property") {
    return {
      Category: PropertyCategory,
      Classification: PropertyClassification,
    };
  }

  return {
    Category: ServiceCategory,
    Classification: ServiceClassification,
  };
}

// -------------------------------------
// Wish Expiration
// صلاحية الرغبة
// -------------------------------------

export function calculateWishExpirationDate(fromDate = new Date()) {
  const expirationDate = new Date(fromDate);

  const originalDay = expirationDate.getDate();

  expirationDate.setDate(1);
  expirationDate.setMonth(expirationDate.getMonth() + 1);

  const lastDayOfTargetMonth = new Date(
    expirationDate.getFullYear(),
    expirationDate.getMonth() + 1,
    0,
  ).getDate();

  expirationDate.setDate(Math.min(originalDay, lastDayOfTargetMonth));

  return expirationDate;
}

// -------------------------------------
// Taxonomy Validation
// التحقق من الفئات والتصنيفات
// -------------------------------------

async function validateTaxonomy(wishType, categoryId, classificationId) {
  const category = assertValidObjectId(categoryId, "category_id");

  const classification = assertValidObjectId(
    classificationId,
    "classification_id",
  );

  const { Category, Classification } = getTaxonomyModels(wishType);

  const categoryRecord = await Category.findById(category);

  if (!categoryRecord) {
    throw NotFound("Wish category was not found.");
  }

  if (!categoryRecord.is_active) {
    throw new AppError(
      400,
      "The selected category is inactive.",
      "INACTIVE_REFERENCE",
      { field: "category_id", id: category },
    );
  }

  const classificationRecord = await Classification.findById(classification);

  if (!classificationRecord) {
    throw NotFound("Wish classification was not found.");
  }

  if (!classificationRecord.is_active) {
    throw new AppError(
      400,
      "The selected classification is inactive.",
      "INACTIVE_REFERENCE",
      { field: "classification_id", id: classification },
    );
  }

  if (!sameId(classificationRecord.category_id, category)) {
    throw new AppError(
      400,
      "The selected classification does not belong to the selected category.",
      "WISH_CLASSIFICATION_MISMATCH",
      {
        category_id: category,
        classification_id: classification,
      },
    );
  }

  return {
    category_id: category,
    classification_id: classification,
  };
}

// -------------------------------------
// Amenities Validation
// التحقق من المرافق
// -------------------------------------

function normalizeAmenityIds(amenities = []) {
  if (!Array.isArray(amenities)) {
    throw new AppError(
      400,
      "Amenities must be an array.",
      "INVALID_WISH_ARRAY",
      { field: "amenities" },
    );
  }

  const ids = amenities.map((id) => assertValidObjectId(id, "amenities"));

  if (new Set(ids).size !== ids.length) {
    throw new AppError(
      400,
      "Duplicate amenities are not allowed.",
      "DUPLICATE_REFERENCE",
      { field: "amenities" },
    );
  }

  return ids;
}

async function validateActiveAmenities(amenityIds) {
  if (amenityIds.length === 0) {
    return;
  }

  const records = await PropertyAmenity.find({
    _id: { $in: amenityIds },
  });

  if (records.length !== amenityIds.length) {
    const foundIds = new Set(records.map((record) => record._id.toString()));

    const missingIds = amenityIds.filter((id) => !foundIds.has(id));

    throw NotFound("One or more selected amenities were not found.");
  }

  const inactive = records.filter((record) => !record.is_active);

  if (inactive.length > 0) {
    throw new AppError(
      400,
      "One or more selected amenities are inactive.",
      "INACTIVE_REFERENCE",
      {
        field: "amenities",
        ids: inactive.map((record) => record._id.toString()),
      },
    );
  }
}

// -------------------------------------
// Geographic Validation
// التحقق الجغرافي
// -------------------------------------

async function validateLocation(location = []) {
  return validateServiceScope(location);
}

// -------------------------------------
// Ownership
// التحقق من الملكية
// -------------------------------------

async function findOwnedWish(wishId, userId) {
  const id = assertValidObjectId(wishId, "wish");
  const ownerId = assertValidObjectId(userId, "user");

  const wish = await Wish.findById(id);

  if (!wish) {
    throw NotFound("Wish was not found.");
  }

  if (!sameId(wish.user_id, ownerId)) {
    throw new AppError(
      403,
      "You are not allowed to access this wish.",
      "FORBIDDEN",
    );
  }

  return wish;
}

// -------------------------------------
// Filters
// الفلاتر
// -------------------------------------

function buildFilter(filter, allowedFields) {
  assertPlainObject(filter, "Filter");
  assertAllowedFields(filter, allowedFields);

  const query = {};

  if (filter.wish_type !== undefined) {
    assertValidWishType(filter.wish_type);
    query.wish_type = filter.wish_type;
  }

  if (filter.status !== undefined) {
    assertValidStatus(filter.status);
    query.status = filter.status;
  }

  if (
    filter.service_mode !== undefined &&
    !WISH_SERVICE_MODES.includes(filter.service_mode)
  ) {
    throw new AppError(400, "Invalid service mode.", "INVALID_SERVICE_MODE");
  }

  for (const field of ["category_id", "classification_id"]) {
    if (filter[field] !== undefined) {
      query[field] = assertValidObjectId(filter[field], field);
    }
  }

  if (filter.service_mode !== undefined) {
    query.service_mode = filter.service_mode;
  }

  return query;
}

// -------------------------------------
// Create Wish
// إنشاء رغبة
// -------------------------------------

export async function createWish(userId, data = {}) {
  assertPlainObject(data, "Wish data");
  assertAllowedFields(data, CREATE_FIELDS);

  const owner = await findUser(userId);

  assertValidWishType(data.wish_type);

  const normalizedData = { ...data };

  const taxonomy = await validateTaxonomy(
    data.wish_type,
    data.category_id,
    data.classification_id,
  );

  normalizedData.category_id = taxonomy.category_id;
  normalizedData.classification_id = taxonomy.classification_id;

  normalizedData.location = await validateLocation(data.location ?? []);

  if (data.wish_type === "property" && data.amenities !== undefined) {
    const amenityIds = normalizeAmenityIds(data.amenities);

    await validateActiveAmenities(amenityIds);

    normalizedData.amenities = amenityIds;
  }

  normalizedData.user_id = owner._id;
  normalizedData.expires_at = calculateWishExpirationDate();

  const wish = new Wish(normalizedData);

  return wish.save();
}

// -------------------------------------
// Update Wish
// تعديل رغبة
// -------------------------------------

export async function updateWish(wishId, userId, updates = {}) {
  assertPlainObject(updates, "Wish updates");
  assertAllowedFields(updates, UPDATE_FIELDS);

  const wish = await findOwnedWish(wishId, userId);

  if (Object.keys(updates).length === 0) {
    return wish;
  }

  const mergedData = {
    wish_type: wish.wish_type,
    category_id: wish.category_id,
    classification_id: wish.classification_id,
    location: wish.location,
    service_mode: wish.service_mode,
    amenities: wish.amenities,
  };

  Object.assign(mergedData, updates);

  const taxonomyChanged =
    (updates.category_id !== undefined &&
      !sameId(updates.category_id, wish.category_id)) ||
    (updates.classification_id !== undefined &&
      !sameId(updates.classification_id, wish.classification_id));

  if (taxonomyChanged) {
    await validateTaxonomy(
      wish.wish_type,
      mergedData.category_id,
      mergedData.classification_id,
    );
  }

  if (updates.location !== undefined || updates.service_mode !== undefined) {
    mergedData.location = await validateLocation(mergedData.location ?? []);
  }

  if (updates.amenities !== undefined) {
    if (wish.wish_type !== "property") {
      throw new AppError(
        400,
        "Amenities are only allowed for property wishes.",
        "INVALID_WISH_FIELDS",
        { field: "amenities" },
      );
    }

    const newAmenityIds = normalizeAmenityIds(updates.amenities);

    const previousIds = new Set(
      (wish.amenities ?? []).map((id) => id.toString()),
    );

    const addedIds = newAmenityIds.filter((id) => !previousIds.has(id));

    await validateActiveAmenities(addedIds);

    mergedData.amenities = newAmenityIds;
  }

  wish.set(updates);

  if (updates.location !== undefined || updates.service_mode !== undefined) {
    wish.location = mergedData.location;
  }

  if (updates.amenities !== undefined) {
    wish.amenities = mergedData.amenities;
  }

  return wish.save();
}

// -------------------------------------
// Update Wish Status
// تغيير حالة الرغبة
// -------------------------------------

export async function updateWishStatus(wishId, userId, status) {
  assertValidStatus(status);

  if (status === "expired") {
    throw new AppError(
      400,
      "Wish expiration is managed by the system.",
      "SYSTEM_MANAGED_STATUS",
    );
  }

  const wish = await findOwnedWish(wishId, userId);

  if (wish.status === status) {
    return wish;
  }

  const allowedTransitions = STATUS_TRANSITIONS[wish.status] ?? [];

  if (!allowedTransitions.includes(status)) {
    throw new AppError(
      400,
      "This wish status transition is not allowed.",
      "INVALID_STATUS_TRANSITION",
      {
        currentStatus: wish.status,
        requestedStatus: status,
      },
    );
  }

  const now = new Date();

  if (status === "active" && wish.expires_at.getTime() <= now.getTime()) {
    throw new AppError(
      400,
      "An expired wish cannot be reactivated.",
      "WISH_EXPIRED",
    );
  }

  const filter = {
    _id: wish._id,
    user_id: wish.user_id,
    status: wish.status,
  };

  if (status === "active") {
    filter.expires_at = { $gt: now };
  }

  const updatedWish = await Wish.findOneAndUpdate(
    filter,
    { $set: { status } },
    {
      returnDocument: "after",
      runValidators: true,
    },
  );

  if (updatedWish) {
    return updatedWish;
  }

  throw new AppError(
    409,
    "The wish status could not be updated because its state has changed.",
    "WISH_STATUS_UPDATE_CONFLICT",
  );
}

// -------------------------------------
// Renew Wish
// تجديد الرغبة
// -------------------------------------

export async function renewWish(wishId, userId) {
  const id = assertValidObjectId(wishId, "wish");
  const ownerId = assertValidObjectId(userId, "user");

  const wish = await findOwnedWish(id, ownerId);

  if (["fulfilled", "cancelled"].includes(wish.status)) {
    throw new AppError(
      400,
      "Fulfilled or cancelled wishes cannot be renewed.",
      "WISH_RENEWAL_NOT_ALLOWED",
    );
  }

  const renewedAt = new Date();

  if (!wish.expires_at || wish.expires_at.getTime() > renewedAt.getTime()) {
    throw new AppError(
      400,
      "A wish can only be renewed after expiration.",
      "WISH_NOT_EXPIRED",
    );
  }

  if (!["active", "paused", "expired"].includes(wish.status)) {
    throw new AppError(
      400,
      "This wish cannot be renewed in its current status.",
      "WISH_RENEWAL_NOT_ALLOWED",
    );
  }

  const expiresAt = calculateWishExpirationDate(renewedAt);

  const renewedWish = await Wish.findOneAndUpdate(
    {
      _id: id,
      user_id: ownerId,
      status: { $in: ["active", "paused", "expired"] },
      expires_at: { $lte: renewedAt },
    },
    {
      $set: {
        status: "active",
        expires_at: expiresAt,
        renewed_at: renewedAt,
      },
      $inc: {
        renewal_count: 1,
      },
    },
    {
      returnDocument: "after",
      runValidators: true,
    },
  );

  if (renewedWish) {
    return renewedWish;
  }

  throw new AppError(
    409,
    "The wish could not be renewed because its state has changed.",
    "WISH_RENEWAL_CONFLICT",
  );
}

// -------------------------------------
// Expire Wishes
// إنهاء صلاحية الرغبات
// -------------------------------------

export async function expireWishes() {
  const now = new Date();

  const result = await Wish.updateMany(
    {
      status: { $in: ["active", "paused"] },
      expires_at: { $lte: now },
    },
    {
      $set: {
        status: "expired",
      },
    },
  );

  return {
    expiredCount: result.modifiedCount,
  };
}

// -------------------------------------
// Get Wish By ID
// جلب رغبة بالمعرّف
// -------------------------------------

export async function getWishById(wishId, requesterId) {
  const id = assertValidObjectId(wishId, "wish");

  const wish = await Wish.findById(id);

  if (!wish) {
    throw NotFound("Wish was not found.");
  }

  const isOwner =
    requesterId !== undefined &&
    requesterId !== null &&
    sameId(wish.user_id, assertValidObjectId(requesterId, "requester"));

  const isPubliclyVisible =
    wish.status === "active" &&
    wish.expires_at instanceof Date &&
    !Number.isNaN(wish.expires_at.getTime()) &&
    wish.expires_at.getTime() > Date.now();

  if (!isOwner && !isPubliclyVisible) {
    throw NotFound("Wish was not found.");
  }

  return wish;
}

// -------------------------------------
// Get Wishes By User
// جلب رغبات المستخدم
// -------------------------------------

export async function getWishesByUser(userId, filter = {}) {
  const owner = await findUser(userId);

  const query = buildFilter(filter, OWNER_FILTER_FIELDS);

  query.user_id = owner._id;

  return Wish.find(query).sort({ createdAt: -1 });
}

// -------------------------------------
// Get Public Wishes
// البحث العام عن الرغبات
// -------------------------------------

export async function getWishes(filter = {}) {
  const query = buildFilter(filter, PUBLIC_FILTER_FIELDS);

  query.status = "active";

  query.expires_at = { $gt: new Date() };

  return Wish.find(query).sort({ createdAt: -1 });
}

// -------------------------------------
// Exports
// -------------------------------------

export default {
  createWish,
  updateWish,
  updateWishStatus,
  renewWish,
  expireWishes,
  getWishById,
  getWishesByUser,
  getWishes,
};
