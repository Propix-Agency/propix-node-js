import { describe, expect, it } from "vitest";
import { AppError, NotFound } from "./appError.js";

describe("AppError", () => {
  describe("Constructor", () => {
    it("creates an instance of AppError", () => {
      const error = new AppError(400, "Bad request");

      expect(error).toBeInstanceOf(Error);
      expect(error).toBeInstanceOf(AppError);
      expect(error.name).toBe("AppError");
    });

    it("stores the HTTP status code", () => {
      const error = new AppError(422, "Validation failed");

      expect(error.statusCode).toBe(422);
    });

    it("accepts valid HTTP status codes between 400 and 599", () => {
      expect(() => new AppError(400, "Bad request")).not.toThrow();
      expect(() => new AppError(599, "Custom server error")).not.toThrow();
    });

    it.each([200, 399, 600, 404.5, "404", null])(
      "rejects an invalid HTTP status code: %s",
      (status) => {
        expect(() => new AppError(status, "Invalid status")).toThrow(
          RangeError,
        );
      },
    );

    it("uses REQUEST_ERROR as the default error code", () => {
      const error = new AppError(400, "Bad request");

      expect(error.code).toBe("REQUEST_ERROR");
    });

    it("stores a custom error code", () => {
      const error = new AppError(
        404,
        "Property not found",
        "PROPERTY_NOT_FOUND",
      );

      expect(error.code).toBe("PROPERTY_NOT_FOUND");
    });

    it.each(["", "   ", null, 123])(
      "rejects an invalid error code: %s",
      (code) => {
        expect(() => new AppError(400, "Bad request", code)).toThrow(
          TypeError,
        );
      },
    );

    it("uses the default error code when undefined is provided", () => {
      const error = new AppError(400, "Bad request", undefined);

      expect(error.code).toBe("REQUEST_ERROR");
    });

    it("stores error details when provided", () => {
      const details = [
        {
          field: "email",
          message: "Invalid email address",
        },
      ];

      const error = new AppError(
        422,
        "Validation failed",
        "VALIDATION_ERROR",
        details,
      );

      expect(error.details).toBe(details);
    });

    it("keeps details undefined when not provided", () => {
      const error = new AppError(400, "Bad request");

      expect(error.details).toBeUndefined();
    });

    it("marks the error as operational", () => {
      const error = new AppError(400, "Bad request");

      expect(error.isOperational).toBe(true);
    });

    it("preserves the error stack", () => {
      const error = new AppError(400, "Bad request");

      expect(error.stack).toBeDefined();
      expect(error.stack).toContain("Bad request");
    });
  });

  describe("NotFound", () => {
    it("creates a 404 AppError", () => {
      const error = NotFound();

      expect(error).toBeInstanceOf(AppError);
      expect(error.statusCode).toBe(404);
      expect(error.code).toBe("NOT_FOUND");
    });

    it("uses the default message when no message is provided", () => {
      const error = NotFound();

      expect(error.message).toBe("Resource Not Found");
    });

    it("accepts a custom error message", () => {
      const error = NotFound("Property was not found.");

      expect(error.message).toBe("Property was not found.");
    });
  });
});
