import User from "../user/user.model.js";
import UserAuthentication from "./userAuthentication.model.js";

const INVALID_CREDENTIALS_MESSAGE = "Invalid sign-in credentials.";

export const authenticateWithPassword = async ({ email, phone, password }) => {
  if (!password || (!email && !phone)) {
    throw new Error(INVALID_CREDENTIALS_MESSAGE);
  }

  const identifierFilter = email
    ? { email: String(email).trim().toLowerCase() }
    : { phone: String(phone).trim() };

  const authentication =
    await UserAuthentication.findOne(identifierFilter).select("+passwordHash");
  if (!authentication || !authentication.passwordHash) {
    throw new Error(INVALID_CREDENTIALS_MESSAGE);
  }

  if (authentication.isLocked()) {
    throw new Error(
      "This account is temporarily locked. Please try again later.",
    );
  }

  const passwordIsValid = await authentication.verifyPassword(password);
  if (!passwordIsValid) {
    authentication.recordFailedLogin();
    await authentication.save();
    throw new Error(INVALID_CREDENTIALS_MESSAGE);
  }

  const user = await User.findById(authentication.userId);
  if (
    !user ||
    user.deletedAt ||
    !["pending", "active"].includes(user.accountStatus)
  ) {
    throw new Error(INVALID_CREDENTIALS_MESSAGE);
  }

  authentication.markAuthenticated();
  await authentication.save();

  return { user, authentication };
};

export const changePassword = async ({
  userId,
  currentPassword,
  newPassword,
}) => {
  const authentication = await UserAuthentication.findOne({ userId }).select(
    "+passwordHash",
  );
  if (!authentication) throw new Error("Authentication record was not found.");

  if (authentication.passwordHash) {
    const isCurrentPasswordValid =
      await authentication.verifyPassword(currentPassword);
    if (!isCurrentPasswordValid)
      throw new Error("Current password is incorrect.");
  }

  await authentication.setPassword(newPassword);
  await authentication.save();
  return authentication;
};

export const linkExternalIdentity = async ({
  userId,
  provider,
  providerUserId,
}) => {
  const authentication = await UserAuthentication.findOne({ userId });
  if (!authentication) throw new Error("Authentication record was not found.");

  const identityOwner = await UserAuthentication.findByExternalIdentity(
    provider,
    providerUserId,
  );
  if (identityOwner && !identityOwner.userId.equals(userId)) {
    throw new Error(
      "This external identity is already linked to another account.",
    );
  }

  authentication.linkExternalIdentity({ provider, providerUserId });
  await authentication.save();
  return authentication;
};

export const unlinkExternalIdentity = async ({
  userId,
  provider,
  providerUserId,
}) => {
  const authentication = await UserAuthentication.findOne({ userId });
  if (!authentication) throw new Error("Authentication record was not found.");

  authentication.unlinkExternalIdentity({ provider, providerUserId });
  await authentication.save();
  return authentication;
};

export default {
  authenticateWithPassword,
  changePassword,
  linkExternalIdentity,
  unlinkExternalIdentity,
};
