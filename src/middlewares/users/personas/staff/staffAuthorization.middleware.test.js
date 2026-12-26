
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AppError } from "../../../errorHandling/appError.js";

import {
  requireStaffPermission,
  requireStaffPermissions,
} from "./staffAuthorization.middleware.js";

import {
  getEffectiveStaffPermissions,
} from "../../../../modules/services/personas/staff/staffPermission.service.js";

vi.mock(
  "../../../../modules/services/personas/staff/staffPermission.service.js",
  () => ({
    getEffectiveStaffPermissions: vi.fn(),
  }),
);

const STAFF_ID = "507f1f77bcf86cd799439011";

const EFFECTIVE_PERMISSIONS = {
  staff_id: STAFF_ID,
  staff_status: "active",
  is_active: true,
  role_keys: ["admin"],
  permission_keys: [
    "properties.create",
    "properties.read",
    "properties.update",
  ],
};

const createRequest = () => ({});

const createNext = () => vi.fn();

const createResolver = (staffId = STAFF_ID) =>
  vi.fn(() => staffId);

const createMiddleware = ({
  permissions = ["properties.read"],
  resolver = createResolver(),
  mode = "all",
} = {}) =>
  requireStaffPermissions(permissions, {
    resolveStaffId: resolver,
    mode,
  });

describe("Staff Authorization Middleware", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    getEffectiveStaffPermissions.mockResolvedValue({
      ...EFFECTIVE_PERMISSIONS,
    });
  });

  describe("requireStaffPermissions factory", () => {
    it("should require a staff ID resolver", () => {
      expect(() =>
        requireStaffPermissions(["properties.read"]),
      ).toThrow();
    });

    it("should reject an invalid resolver", () => {
      expect(() =>
        requireStaffPermissions(["properties.read"], {
          resolveStaffId: "invalid",
        }),
      ).toThrow();
    });

    it("should reject an invalid authorization mode", () => {
      expect(() =>
        requireStaffPermissions(["properties.read"], {
          resolveStaffId: createResolver(),
          mode: "invalid",
        }),
      ).toThrow();
    });

    it("should reject an empty permissions array", () => {
      expect(() =>
        requireStaffPermissions([], {
          resolveStaffId: createResolver(),
        }),
      ).toThrow();
    });

    it("should reject invalid permission keys", () => {
      expect(() =>
        requireStaffPermissions(["invalid"], {
          resolveStaffId: createResolver(),
        }),
      ).toThrow();
    });

    it("should accept a single permission key", () => {
      expect(() =>
        requireStaffPermissions("properties.read", {
          resolveStaffId: createResolver(),
        }),
      ).not.toThrow();
    });

    it("should accept an array of permission keys", () => {
      expect(() =>
        requireStaffPermissions(
          ["properties.read", "properties.create"],
          {
            resolveStaffId: createResolver(),
          },
        ),
      ).not.toThrow();
    });

    it("should support the all authorization mode", () => {
      expect(() =>
        requireStaffPermissions(["properties.read"], {
          resolveStaffId: createResolver(),
          mode: "all",
        }),
      ).not.toThrow();
    });

    it("should support the any authorization mode", () => {
      expect(() =>
        requireStaffPermissions(["properties.read"], {
          resolveStaffId: createResolver(),
          mode: "any",
        }),
      ).not.toThrow();
    });
  });

  describe("Authentication identity resolution", () => {
    it("should reject a missing staff ID", async () => {
      const middleware = createMiddleware({
        resolver: vi.fn(() => undefined),
      });

      const req = createRequest();
      const next = createNext();

      await middleware(req, {}, next);

      const error = next.mock.calls[0][0];

      expect(error).toBeInstanceOf(AppError);
      expect(error.statusCode).toBe(401);
      expect(error.code).toBe("STAFF_AUTHENTICATION_REQUIRED");

      expect(getEffectiveStaffPermissions).not.toHaveBeenCalled();
    });

    it("should reject an invalid staff ID", async () => {
      const middleware = createMiddleware({
        resolver: createResolver("invalid-id"),
      });

      const next = createNext();

      await middleware(createRequest(), {}, next);

      const error = next.mock.calls[0][0];

      expect(error).toBeInstanceOf(AppError);
      expect(error.statusCode).toBe(401);
      expect(error.code).toBe("STAFF_AUTHENTICATION_REQUIRED");

      expect(getEffectiveStaffPermissions).not.toHaveBeenCalled();
    });

    it("should resolve the staff ID from the request", async () => {
      const req = {
        auth: {
          staff_id: STAFF_ID,
        },
      };

      const resolver = vi.fn((request) => request.auth.staff_id);

      const middleware = createMiddleware({
        resolver,
      });

      const next = createNext();

      await middleware(req, {}, next);

      expect(resolver).toHaveBeenCalledWith(req);
      expect(getEffectiveStaffPermissions).toHaveBeenCalledWith(
        STAFF_ID,
      );
    });

    it("should support an asynchronous staff ID resolver", async () => {
      const resolver = vi.fn(async () => STAFF_ID);

      const middleware = createMiddleware({
        resolver,
      });

      const next = createNext();

      await middleware(createRequest(), {}, next);

      expect(resolver).toHaveBeenCalledOnce();
      expect(getEffectiveStaffPermissions).toHaveBeenCalledWith(
        STAFF_ID,
      );
      expect(next).toHaveBeenCalledOnce();
    });

    it("should forward resolver errors to next", async () => {
      const resolverError = new Error("Resolver failed");

      const resolver = vi.fn(() => {
        throw resolverError;
      });

      const middleware = createMiddleware({
        resolver,
      });

      const next = createNext();

      await middleware(createRequest(), {}, next);

      expect(next).toHaveBeenCalledWith(resolverError);
      expect(getEffectiveStaffPermissions).not.toHaveBeenCalled();
    });

    it("should forward rejected asynchronous resolver errors", async () => {
      const resolverError = new Error("Async resolver failed");

      const resolver = vi.fn().mockRejectedValue(resolverError);

      const middleware = createMiddleware({
        resolver,
      });

      const next = createNext();

      await middleware(createRequest(), {}, next);

      expect(next).toHaveBeenCalledWith(resolverError);
      expect(getEffectiveStaffPermissions).not.toHaveBeenCalled();
    });
  });

  describe("Permission authorization", () => {
    it("should allow access when all required permissions exist", async () => {
      const middleware = createMiddleware({
        permissions: [
          "properties.read",
          "properties.create",
        ],
      });

      const req = createRequest();
      const next = createNext();

      await middleware(req, {}, next);

      expect(getEffectiveStaffPermissions).toHaveBeenCalledWith(
        STAFF_ID,
      );

      expect(next).toHaveBeenCalledOnce();
      expect(next).toHaveBeenCalledWith();

      expect(req.staffAuthorization).toMatchObject({
        staff_id: STAFF_ID,
        permission_keys: EFFECTIVE_PERMISSIONS.permission_keys,
      });
    });

    it("should deny access when one required permission is missing in all mode", async () => {
      const middleware = createMiddleware({
        permissions: [
          "properties.read",
          "properties.delete",
        ],
        mode: "all",
      });

      const next = createNext();

      await middleware(createRequest(), {}, next);

      const error = next.mock.calls[0][0];

      expect(error).toBeInstanceOf(AppError);
      expect(error.statusCode).toBe(403);
      expect(error.code).toBe("STAFF_PERMISSION_DENIED");
    });

    it("should allow access when at least one permission exists in any mode", async () => {
      const middleware = createMiddleware({
        permissions: [
          "properties.read",
          "properties.delete",
        ],
        mode: "any",
      });

      const req = createRequest();
      const next = createNext();

      await middleware(req, {}, next);

      expect(next).toHaveBeenCalledOnce();
      expect(next).toHaveBeenCalledWith();
      expect(req.staffAuthorization).toBeDefined();
    });

    it("should deny access when no required permission exists in any mode", async () => {
      const middleware = createMiddleware({
        permissions: [
          "properties.delete",
          "properties.archive",
        ],
        mode: "any",
      });

      const next = createNext();

      await middleware(createRequest(), {}, next);

      const error = next.mock.calls[0][0];

      expect(error).toBeInstanceOf(AppError);
      expect(error.statusCode).toBe(403);
      expect(error.code).toBe("STAFF_PERMISSION_DENIED");
    });

    it("should use all mode by default", async () => {
      const middleware = createMiddleware({
        permissions: [
          "properties.read",
          "properties.delete",
        ],
      });

      const next = createNext();

      await middleware(createRequest(), {}, next);

      const error = next.mock.calls[0][0];

      expect(error).toBeInstanceOf(AppError);
      expect(error.statusCode).toBe(403);
    });

    it("should forward permission service errors to next", async () => {
      const serviceError = new AppError(
        404,
        "Staff not found.",
        "STAFF_NOT_FOUND",
      );

      getEffectiveStaffPermissions.mockRejectedValueOnce(
        serviceError,
      );

      const middleware = createMiddleware();
      const next = createNext();

      await middleware(createRequest(), {}, next);

      expect(next).toHaveBeenCalledWith(serviceError);
    });

    it("should not call next without an error more than once", async () => {
      const middleware = createMiddleware();
      const next = createNext();

      await middleware(createRequest(), {}, next);

      expect(next).toHaveBeenCalledOnce();
      expect(next).toHaveBeenCalledWith();
    });
  });

  describe("requireStaffPermission helper", () => {
    it("should create middleware for a single permission", async () => {
      const middleware = requireStaffPermission(
        "properties.create",
        {
          resolveStaffId: createResolver(),
        },
      );

      const next = createNext();

      await middleware(createRequest(), {}, next);

      expect(getEffectiveStaffPermissions).toHaveBeenCalledWith(
        STAFF_ID,
      );

      expect(next).toHaveBeenCalledOnce();
      expect(next).toHaveBeenCalledWith();
    });

    it("should deny access when the required permission is missing", async () => {
      const middleware = requireStaffPermission(
        "properties.delete",
        {
          resolveStaffId: createResolver(),
        },
      );

      const next = createNext();

      await middleware(createRequest(), {}, next);

      const error = next.mock.calls[0][0];

      expect(error).toBeInstanceOf(AppError);
      expect(error.statusCode).toBe(403);
      expect(error.code).toBe("STAFF_PERMISSION_DENIED");
    });

    it("should reject an invalid permission key", () => {
      expect(() =>
        requireStaffPermission("invalid", {
          resolveStaffId: createResolver(),
        }),
      ).toThrow();
    });

    it("should reject inactive staff accounts", async () => {
      getEffectiveStaffPermissions.mockResolvedValue({
        ...EFFECTIVE_PERMISSIONS,
        is_active: false,
        staff_status: "suspended",
        permission_keys: ["properties.read"],
      });

      const middleware = createMiddleware();
      const req = createRequest();
      const next = createNext();

      await middleware(req, {}, next);

      const error = next.mock.calls[0][0];

      expect(error).toBeInstanceOf(AppError);
      expect(error.statusCode).toBe(403);
      expect(error.code).toBe("STAFF_ACCOUNT_INACTIVE");

      expect(req.staffAuthorization).toBeUndefined();
    });
  });
});
