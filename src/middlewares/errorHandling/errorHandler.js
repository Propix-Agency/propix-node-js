
import mongoose from "mongoose";

import { AppError } from "./appError.js";
import { logger } from "./logger.js";

export function notFoundHandler(req, res, _next) {
  res.status(404).json({
    success: false,
    error: {
      code: "ROUTE_NOT_FOUND",
      message: `Route not found: ${req.originalUrl}`,
    },
  });
}

export function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  let status = 500;
  let code = "INTERNAL_SERVER_ERROR";
  let message = "Internal server error";
  let details;
  let isOperational = false;

  // AppError: trusted application-level operational errors.
  if (err instanceof AppError) {
    status = err.statusCode;
    code = err.code;
    message = err.message;
    details = err.details;
    isOperational = true;
  }

  // Mongoose Validation Error.
  else if (err instanceof mongoose.Error.ValidationError) {
    status = 422;
    code = "VALIDATION_ERROR";
    message = "Request validation failed.";

    details = Object.keys(err.errors ?? {}).map((field) => ({
      field,
      message: "Invalid value.",
    }));
  }

  // MongoDB Duplicate Key Error.
  else if (err?.code === 11000) {
    status = 409;
    code = "DUPLICATED_RESOURCE";
    message = "A resource with the same value already exists.";
  }

  // Mongoose Cast Error.
  else if (err instanceof mongoose.Error.CastError) {
    status = 400;
    code = "INVALID_ID";
    message = "Invalid resource identifier or value.";
  }

  // Mongoose Strict Mode Error.
  else if (err instanceof mongoose.Error.StrictModeError) {
    status = 400;
    code = "UNKNOWN_FIELD";
    message = "Request contains an unsupported field.";
  }

  // Express JSON Parser Errors.
  else if (err?.type === "entity.parse.failed") {
    status = 400;
    code = "INVALID_JSON";
    message = "Request body contains invalid JSON.";
  }

  // Express Payload Size Error.
  else if (err?.type === "entity.too.large") {
    status = 413;
    code = "PAYLOAD_TOO_LARGE";
    message = "Request body is too large.";
  }

  // Mongoose Document Not Found.
  else if (err instanceof mongoose.Error.DocumentNotFoundError) {
    status = 404;
    code = "RESOURCE_NOT_FOUND";
    message = "Resource not found.";
  }

  // Mongoose Model Overwrite Error.
  else if (err instanceof mongoose.Error.OverwriteModelError) {
    status = 500;
    code = "INTERNAL_SERVER_ERROR";
    message = "Internal server error";
  }

  // Unexpected Errors.
  if (!Number.isInteger(status) || status < 400 || status > 599) {
    status = 500;
    code = "INTERNAL_SERVER_ERROR";
    message = "Internal server error";
    details = undefined;
    isOperational = false;
  }

  // Log server-side errors without exposing sensitive error details.
  if (status >= 500) {
    logger.error("Internal server error", {
      requestId: req.requestId,
      method: req.method,
      path: req.path,
      status,
      code,
      errorName: typeof err?.name === "string" ? err.name : "Error",
    });

    // Hide non-operational server error messages in production.
    if (process.env.NODE_ENV === "production" && !isOperational) {
      message = "Internal server error";
      details = undefined;
    }
  }

  return res.status(status).json({
    success: false,
    error: {
      code,
      message,
      ...(details !== undefined && details !== null ? { details } : {}),
    },
  });
}
