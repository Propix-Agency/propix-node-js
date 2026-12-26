import mongoose from "mongoose";

import OwnerProfile from "../../../models/personas/users/owner/owner.model.js";
import BrokerProfile from "../../../models/personas/users/broker/broker.model.js";
import ServiceProviderProfile from "../../../models/personas/users/serviceProvider/serviceProvider.model.js";

import Portfolio, {
  PORTFOLIO_PROFILE_TYPES,
} from "../../../models/business/portfolio/portfolio.model.js";

import {
  AppError,
  NotFound,
} from "../../../../middlewares/errorHandling/appError.js";

const PROFILE_MODELS = Object.freeze({
  OwnerProfile,
  BrokerProfile,
  ServiceProviderProfile,
});

const CREATE_FIELDS = [
  "profile_type",
  "profile_id",
  "cover_image",
  "avatar_image",
  "description",
];

const UPDATE_FIELDS = ["cover_image", "avatar_image", "description"];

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
    throw new AppError(400, message, "INVALID_PORTFOLIO_DATA");
  }
}

function assertAllowedFields(data, allowedFields) {
  const unknownFields = Object.keys(data).filter(
    (field) => !allowedFields.includes(field),
  );

  if (unknownFields.length > 0) {
    throw new AppError(
      400,
      "The portfolio contains unsupported fields.",
      "INVALID_PORTFOLIO_FIELDS",
      { fields: unknownFields },
    );
  }
}

function getProfileModel(profileType) {
  if (!PORTFOLIO_PROFILE_TYPES.includes(profileType)) {
    throw new AppError(
      400,
      "The selected profile type is not supported.",
      "INVALID_PROFILE_TYPE",
      {
        profile_type: profileType,
        allowed_types: PORTFOLIO_PROFILE_TYPES,
      },
    );
  }

  return PROFILE_MODELS[profileType];
}

async function findProfileOrThrow(profileType, profileId) {
  const ProfileModel = getProfileModel(profileType);

  const id = assertValidObjectId(profileId, "profile_id");

  const profile = await ProfileModel.findById(id);

  if (!profile) {
    throw NotFound("The selected profile was not found.");
  }

  return profile;
}

function isDuplicatePortfolioError(error) {
  return error?.code === 11000;
}

/**
 * Creates one portfolio for an existing profile.
 */
export async function createPortfolio(data = {}) {
  assertObjectData(data, "Portfolio data must be an object.");

  assertAllowedFields(data, CREATE_FIELDS);

  const normalizedData = { ...data };

  const profile = await findProfileOrThrow(
    normalizedData.profile_type,
    normalizedData.profile_id,
  );

  const portfolio = new Portfolio({
    ...normalizedData,
    profile_id: profile._id,
  });

  try {
    return await portfolio.save();
  } catch (error) {
    if (isDuplicatePortfolioError(error)) {
      throw new AppError(
        409,
        "This profile already has a portfolio.",
        "PORTFOLIO_ALREADY_EXISTS",
        {
          profile_type: normalizedData.profile_type,
          profile_id: String(profile._id),
        },
      );
    }

    throw error;
  }
}

/**
 * Updates portfolio information.
 *
 * Ownership fields cannot be changed.
 */
export async function updatePortfolio(portfolioId, updates = {}) {
  const id = assertValidObjectId(portfolioId, "portfolio");

  assertObjectData(updates, "Portfolio updates must be an object.");

  assertAllowedFields(updates, UPDATE_FIELDS);

  const portfolio = await Portfolio.findById(id);

  if (!portfolio) {
    throw NotFound("Portfolio was not found.");
  }

  portfolio.set(updates);

  return portfolio.save();
}

/**
 * Deletes an existing portfolio.
 */
export async function deletePortfolio(portfolioId) {
  const id = assertValidObjectId(portfolioId, "portfolio");

  const portfolio = await Portfolio.findById(id);

  if (!portfolio) {
    throw NotFound("Portfolio was not found.");
  }

  await portfolio.deleteOne();

  return portfolio;
}

/**
 * Retrieves a portfolio by its ID.
 */
export async function getPortfolioById(portfolioId) {
  const id = assertValidObjectId(portfolioId, "portfolio");

  const portfolio = await Portfolio.findById(id);

  if (!portfolio) {
    throw NotFound("Portfolio was not found.");
  }

  return portfolio;
}

/**
 * Retrieves the portfolio belonging to a specific profile.
 */
export async function getPortfolioByProfile(profileType, profileId) {
  const profile = await findProfileOrThrow(profileType, profileId);

  const portfolio = await Portfolio.findOne({
    profile_type: profileType,
    profile_id: profile._id,
  });

  if (!portfolio) {
    throw NotFound("Portfolio was not found for this profile.");
  }

  return portfolio;
}

export default {
  createPortfolio,
  updatePortfolio,
  deletePortfolio,
  getPortfolioById,
  getPortfolioByProfile,
};

/*
Portfolio Service — خدمة معرض الأعمال
ستدعم الخدمة العمليات التالية:
العملية	الوظيفة
createPortfolio	إنشاء معرض لملف شخصي
updatePortfolio	تعديل بيانات المعرض
deletePortfolio	حذف المعرض
getPortfolioById	جلب المعرض بواسطة معرّفه
getPortfolioByProfile	جلب المعرض بواسطة نوع ومعرّف الملف الشخصي

وسنضمن أن إنشاء معرض ثانٍ للـ Profile نفسه يعيد خطأ واضحاً، حتى عند حدوث محاولتي إنشاء متزامنتين.
ملاحظتان تصميميتان:
- لا نسمح بتغيير profile_type أو profile_id عند التعديل؛ لأن هوية مالك المعرض ثابتة منذ إنشائه.
- لا نتحقق من is_active في ملفات Profile؛ فهذه الحقول غير موجودة في النماذج الحالية التي نعتمدها. نتحقق من وجود الملف الشخصي ونوعه فقط.

*/
