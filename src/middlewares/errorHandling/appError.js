
export class AppError extends Error {
  constructor(status, message, code = "REQUEST_ERROR", details) {
    super(message);

    if (!Number.isInteger(status) || status < 400 || status > 599) {
      throw new RangeError(
        "AppError status must be an integer between 400 and 599.",
      );
    }

    if (typeof code !== "string" || code.trim().length === 0) {
      throw new TypeError("AppError code must be a non-empty string.");
    }

    this.name = "AppError";
    this.statusCode = status;
    this.code = code;
    this.details = details;
    this.isOperational = true;

    Error.captureStackTrace?.(this, this.constructor);
  }
}

export const NotFound = (message = "Resource Not Found") => {
  return new AppError(404, message, "NOT_FOUND");
};
