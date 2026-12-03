import mongoose from "mongoose";
import UserAuthentication from "../userAuthentication/userAuthentication.model.js";
import User from "./user.model.js";

const PROFILE_FIELDS = Object.freeze([
  "firstName",
  "lastName",
  "aliasName",
  "avatar",
  "bio",
  "address",
  "location",
]);

export const createUserAccount = async ({
  userData = {},
  authenticationData = {},
}) => {
  const session = await mongoose.startSession();
  let createdUser;

  try {
    await session.withTransaction(async () => {
      [createdUser] = await User.create([userData], { session });

      const authentication = new UserAuthentication({
        userId: createdUser._id,
        email: authenticationData.email,
        phone: authenticationData.phone,
        externalIdentities: authenticationData.externalIdentities ?? [],
      });

      if (authenticationData.password) {
        await authentication.setPassword(authenticationData.password);
      }

      await authentication.save({ session });
    });
  } finally {
    await session.endSession();
  }

  return createdUser;
};

export const getUserById = async (userId, { includeDeleted = false } = {}) => {
  const filter = { _id: userId };
  if (!includeDeleted) filter.deletedAt = null;
  return User.findOne(filter);
};

export const updateUserProfile = async (userId, updates = {}) => {
  const allowedUpdates = Object.fromEntries(
    Object.entries(updates).filter(([field]) => PROFILE_FIELDS.includes(field)),
  );

  if (!Object.keys(allowedUpdates).length) {
    throw new Error("No permitted profile fields were provided.");
  }

  const user = await User.findOne({ _id: userId, deletedAt: null });
  if (!user) throw new Error("User was not found.");

  for (const [field, value] of Object.entries(allowedUpdates)) {
    user.set(field, value);
  }

  await user.save();
  return user;
};

export const changeUserAccountStatus = async (userId, accountStatus) => {
  const user = await User.findOne({ _id: userId, deletedAt: null });
  if (!user) throw new Error("User was not found.");

  user.accountStatus = accountStatus;
  await user.save();
  return user;
};

export const softDeleteUser = async (
  userId,
  { deletedAt = new Date() } = {},
) => {
  const user = await User.findOne({ _id: userId, deletedAt: null });
  if (!user) throw new Error("User was not found or has already been deleted.");

  user.deletedAt = deletedAt;
  user.accountStatus = "disabled";
  await user.save();
  return user;
};

export const restoreUser = async (userId) => {
  const user = await User.findOne({ _id: userId, deletedAt: { $ne: null } });
  if (!user) throw new Error("Deleted user was not found.");

  user.deletedAt = null;
  user.accountStatus = "pending";
  await user.save();
  return user;
};

export default {
  createUserAccount,
  getUserById,
  updateUserProfile,
  changeUserAccountStatus,
  softDeleteUser,
  restoreUser,
};
