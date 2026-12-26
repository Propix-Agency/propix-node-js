export const SYSTEM_ROLE_KEYS = Object.freeze([
  "admin",
  "moderator",
  "support",
]);

export const ROLE_KEY_MIN_LENGTH = 3;
export const ROLE_KEY_MAX_LENGTH = 50;

export const ROLE_KEY_PATTERN = /^[a-z][a-z0-9_-]*$/;
