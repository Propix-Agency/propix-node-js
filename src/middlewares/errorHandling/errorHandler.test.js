import mongoose from "mongoose";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AppError } from "./appError.js";
import { errorHandler, notFoundHandler } from "./errorHandler.js";

const createRequest = () => ({
  method: "POST",
  path: "/api/properties",
  originalUrl: "/api/properties",
  requestId: "test-request-id",
});

const createResponse = () => {
  const res = {
    headersSent: false,
    status: vi.fn(),
    json: vi.fn(),
  };

  res.status.mockReturnValue(res);
  res.json.mockReturnValue(res);

  return res;
};

const createNext = () => vi.fn();

const executeErrorHandler = (error) => {
  const req = createRequest();
  const res = createResponse();
  const next = createNext();

  errorHandler(error, req, res, next);

  return { req, res, next };
};

const createMongooseError = (ErrorType, properties = {}) => {
  return Object.assign(Object.create(ErrorType.prototype), properties);
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("Central Error Handler", () => {
  describe("AppError", () => {
    it("returns the AppError status, code, and message", () => {
      const error = new AppError(
        404,
        "Property was not found.",
        "PROPERTY_NOT_FOUND",
      );

      const { res } = executeErrorHandler(error);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({
        success: false,
        error: {
          code: "PROPERTY_NOT_FOUND",
          message: "Property was not found.",
        },
      });
    });

    it("includes AppError details when provided", () => {
      const details = [
        {
          field: "email",
          message: "Invalid email address.",
        },
      ];

      const error = new AppError(
        422,
        "Validation failed.",
        "VALIDATION_ERROR",
        details,
      );

      const { res } = executeErrorHandler(error);

      expect(res.json).toHaveBeenCalledWith({
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Validation failed.",
          details,
        },
      });
    });

    it("does not log operational 4xx errors", () => {
      const consoleSpy = vi.spyOn(console, "error");

      executeErrorHandler(new AppError(403, "Access denied.", "FORBIDDEN"));

      expect(consoleSpy).not.toHaveBeenCalled();
    });

    it("logs operational 5xx errors", () => {
      const consoleSpy = vi.spyOn(console, "error");

      executeErrorHandler(
        new AppError(503, "Service unavailable.", "SERVICE_UNAVAILABLE"),
      );

      expect(consoleSpy).toHaveBeenCalledOnce();
    });

    it("preserves operational AppError messages in production", () => {
      vi.stubEnv("NODE_ENV", "production");

      const error = new AppError(
        503,
        "Service temporarily unavailable.",
        "SERVICE_UNAVAILABLE",
      );

      const { res } = executeErrorHandler(error);

      expect(res.json).toHaveBeenCalledWith({
        success: false,
        error: {
          code: "SERVICE_UNAVAILABLE",
          message: "Service temporarily unavailable.",
        },
      });
    });
  });

  describe("Unexpected Errors", () => {
    it("returns a generic 500 response for ordinary errors", () => {
      const error = new Error("Sensitive internal information");

      const { res } = executeErrorHandler(error);

      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({
        success: false,
        error: {
          code: "INTERNAL_SERVER_ERROR",
          message: "Internal server error",
        },
      });
    });

    it("does not trust statusCode and code on ordinary errors", () => {
      const error = Object.assign(new Error("Unexpected error"), {
        statusCode: 403,
        code: "FAKE_FORBIDDEN",
      });

      const { res } = executeErrorHandler(error);

      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({
        success: false,
        error: {
          code: "INTERNAL_SERVER_ERROR",
          message: "Internal server error",
        },
      });
    });

    it("does not expose unexpected error messages in production", () => {
      vi.stubEnv("NODE_ENV", "production");

      const error = new Error(
        "Database password and internal connection details",
      );

      const { res } = executeErrorHandler(error);

      const response = res.json.mock.calls[0][0];

      expect(response.error.message).toBe("Internal server error");
      expect(JSON.stringify(response)).not.toContain("Database password");
    });

    it("does not expose unexpected error messages in development", () => {
      vi.stubEnv("NODE_ENV", "development");

      const { res } = executeErrorHandler(
        new Error("Internal diagnostic message"),
      );

      expect(res.json).toHaveBeenCalledWith({
        success: false,
        error: {
          code: "INTERNAL_SERVER_ERROR",
          message: "Internal server error",
        },
      });
    });

    it("logs structured server error data without exposing original error details", () => {
      const consoleSpy = vi.spyOn(console, "error");

      const error = new Error("Sensitive internal information");

      executeErrorHandler(error);

      expect(consoleSpy).toHaveBeenCalledOnce();

      const loggedOutput = consoleSpy.mock.calls[0][0];

      expect(typeof loggedOutput).toBe("string");

      const loggedError = JSON.parse(loggedOutput);

      expect(loggedError).toMatchObject({
        method: "POST",
        path: "/api/properties",
        status: 500,
        code: "INTERNAL_SERVER_ERROR",
        errorName: "Error",
        level: "error",
        message: "Internal server error",
        requestId: "test-request-id",
      });

      expect(loggedError).not.toHaveProperty("stack");
      expect(loggedError).not.toHaveProperty("originalError");

      expect(loggedOutput).not.toContain("Sensitive internal information");
    });
  });

  describe("Mongoose Errors", () => {
    it("handles ValidationError without exposing raw validation messages", () => {
      const error = createMongooseError(
        mongoose.Error.ValidationError.prototype.constructor,
        {
          errors: {
            email: new Error("Sensitive validator details"),
            name: new Error("Another internal validation message"),
          },
        },
      );

      const { res } = executeErrorHandler(error);

      expect(res.status).toHaveBeenCalledWith(422);
      expect(res.json).toHaveBeenCalledWith({
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Request validation failed.",
          details: [
            {
              field: "email",
              message: "Invalid value.",
            },
            {
              field: "name",
              message: "Invalid value.",
            },
          ],
        },
      });
    });

    it("handles Duplicate Key errors", () => {
      const error = Object.assign(new Error("Internal duplicate details"), {
        code: 11000,
      });

      const { res } = executeErrorHandler(error);

      expect(res.status).toHaveBeenCalledWith(409);
      expect(res.json).toHaveBeenCalledWith({
        success: false,
        error: {
          code: "DUPLICATED_RESOURCE",
          message: "A resource with the same value already exists.",
        },
      });
    });

    it("handles CastError without exposing the raw error message", () => {
      const error = createMongooseError(mongoose.Error.CastError, {
        path: "_id",
        message: "Sensitive cast information",
      });

      const { res } = executeErrorHandler(error);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({
        success: false,
        error: {
          code: "INVALID_ID",
          message: "Invalid resource identifier or value.",
        },
      });
    });

    it("handles StrictModeError without exposing internal details", () => {
      const error = createMongooseError(mongoose.Error.StrictModeError, {
        message: "Internal strict mode details",
      });

      const { res } = executeErrorHandler(error);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({
        success: false,
        error: {
          code: "UNKNOWN_FIELD",
          message: "Request contains an unsupported field.",
        },
      });
    });

    it("handles DocumentNotFoundError", () => {
      const error = createMongooseError(mongoose.Error.DocumentNotFoundError);

      const { res } = executeErrorHandler(error);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({
        success: false,
        error: {
          code: "RESOURCE_NOT_FOUND",
          message: "Resource not found.",
        },
      });
    });

    it("treats OverwriteModelError as an internal server error", () => {
      const error = createMongooseError(mongoose.Error.OverwriteModelError);

      const { res } = executeErrorHandler(error);

      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({
        success: false,
        error: {
          code: "INTERNAL_SERVER_ERROR",
          message: "Internal server error",
        },
      });
    });
  });

  describe("Express Body Parser Errors", () => {
    it("handles invalid JSON requests", () => {
      const error = Object.assign(new Error("Invalid JSON"), {
        type: "entity.parse.failed",
      });

      const { res } = executeErrorHandler(error);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({
        success: false,
        error: {
          code: "INVALID_JSON",
          message: "Request body contains invalid JSON.",
        },
      });
    });

    it("handles oversized request bodies", () => {
      const error = Object.assign(new Error("Payload too large"), {
        type: "entity.too.large",
      });

      const { res } = executeErrorHandler(error);

      expect(res.status).toHaveBeenCalledWith(413);
      expect(res.json).toHaveBeenCalledWith({
        success: false,
        error: {
          code: "PAYLOAD_TOO_LARGE",
          message: "Request body is too large.",
        },
      });
    });
  });

  describe("Response Handling", () => {
    it("forwards errors when response headers have already been sent", () => {
      const error = new Error("Late error");
      const req = createRequest();
      const res = createResponse();
      const next = createNext();

      res.headersSent = true;

      errorHandler(error, req, res, next);

      expect(next).toHaveBeenCalledWith(error);
      expect(res.status).not.toHaveBeenCalled();
      expect(res.json).not.toHaveBeenCalled();
    });
  });

  describe("Not Found Handler", () => {
    it("returns a standardized route not found response", () => {
      const req = {
        originalUrl: "/api/unknown",
      };

      const res = createResponse();

      notFoundHandler(req, res, createNext());

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({
        success: false,
        error: {
          code: "ROUTE_NOT_FOUND",
          message: "Route not found: /api/unknown",
        },
      });
    });
  });
});
