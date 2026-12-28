import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";

import app from "./app.js";
import { AppError } from "./middlewares/errorHandling/appError.js";
import { errorHandler } from "./middlewares/errorHandling/errorHandler.js";

describe("Application Integration", () => {
  describe("Health Check", () => {
    it("returns a successful response from GET /health", async () => {
      const response = await request(app).get("/health");

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        success: true,
        message: "Propix API is running and responding successfully",
      });
    });
  });

  describe("Request ID Middleware", () => {
    it("generates a unique request ID and returns it in the response header", async () => {
      const firstResponse = await request(app).get("/health");
      const secondResponse = await request(app).get("/health");

      const firstRequestId = firstResponse.headers["x-request-id"];
      const secondRequestId = secondResponse.headers["x-request-id"];

      expect(firstRequestId).toBeDefined();
      expect(secondRequestId).toBeDefined();

      expect(firstRequestId).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
      );

      expect(secondRequestId).not.toBe(firstRequestId);
    });
  });


  describe("HTTP Access Logging Security", () => {
    it("excludes query strings and sensitive values while preserving the request ID", async () => {
      const stdoutSpy = vi
        .spyOn(process.stdout, "write")
        .mockImplementation(() => true);

      try {
        const response = await request(app).get("/health?token=secret-value");

        const accessLogOutput = stdoutSpy.mock.calls
          .map(([chunk]) =>
            typeof chunk === "string" ? chunk : chunk.toString(),
          )
          .find((output) => output.includes('"message":"HTTP request"'));

        expect(accessLogOutput).toBeDefined();

        const accessLog = JSON.parse(accessLogOutput.trim());

        expect(accessLog).toMatchObject({
          level: "info",
          message: "HTTP request",
          method: "GET",
          path: "/health",
          status: 200,
        });

        expect(accessLog.requestId).toBe(response.headers["x-request-id"]);

        expect(accessLogOutput).not.toContain("secret-value");
        expect(accessLog.path).not.toContain("?");
      } finally {
        stdoutSpy.mockRestore();
      }
    });
  });


  describe("Centralized 404 Handling", () => {
    it("returns the standardized response for unknown routes", async () => {
      const response = await request(app).get("/unknown-route");

      expect(response.status).toBe(404);
      expect(response.body).toEqual({
        success: false,
        error: {
          code: "ROUTE_NOT_FOUND",
          message: "Route not found: /unknown-route",
        },
      });
    });
  });

  describe("Body Parser Error Handling", () => {
    it("forwards invalid JSON errors to the central error handler", async () => {
      const response = await request(app)
        .post("/health")
        .set("Content-Type", "application/json")
        .send('{"name":');

      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        success: false,
        error: {
          code: "INVALID_JSON",
          message: "Request body contains invalid JSON.",
        },
      });
    });
  });

  describe("Express 5 Async Error Handling", () => {
    it("automatically forwards rejected route promises to the error handler", async () => {
      const testApp = express();

      testApp.get("/async-error", async (_req, _res) => {
        throw new AppError(
          409,
          "The requested operation conflicts with the current resource state.",
          "RESOURCE_CONFLICT",
        );
      });

      testApp.use(errorHandler);

      const response = await request(testApp).get("/async-error");

      expect(response.status).toBe(409);
      expect(response.body).toEqual({
        success: false,
        error: {
          code: "RESOURCE_CONFLICT",
          message:
            "The requested operation conflicts with the current resource state.",
        },
      });
    });
  });
});
