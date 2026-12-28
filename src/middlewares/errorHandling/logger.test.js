
import { afterEach, describe, expect, it, vi } from "vitest";

import { logger } from "./logger.js";

describe("Logger", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("Info Level", () => {
    it("writes structured JSON logs using console.info", () => {
      const consoleSpy = vi.spyOn(console, "info");

      logger.info("Application started", {
        environment: "test",
      });

      expect(consoleSpy).toHaveBeenCalledOnce();

      const output = consoleSpy.mock.calls[0][0];
      const entry = JSON.parse(output);

      expect(entry).toMatchObject({
        level: "info",
        message: "Application started",
        environment: "test",
      });

      expect(entry.timestamp).toBeDefined();
      expect(new Date(entry.timestamp).toISOString()).toBe(
        entry.timestamp,
      );
    });
  });

  describe("Warn Level", () => {
    it("writes structured JSON logs using console.warn", () => {
      const consoleSpy = vi.spyOn(console, "warn");

      logger.warn("Resource warning", {
        resource: "property",
      });

      expect(consoleSpy).toHaveBeenCalledOnce();

      const entry = JSON.parse(consoleSpy.mock.calls[0][0]);

      expect(entry).toMatchObject({
        level: "warn",
        message: "Resource warning",
        resource: "property",
      });
    });
  });

  describe("Error Level", () => {
    it("writes structured JSON logs using console.error", () => {
      const consoleSpy = vi.spyOn(console, "error");

      logger.error("Database unavailable", {
        requestId: "test-request-id",
      });

      expect(consoleSpy).toHaveBeenCalledOnce();

      const entry = JSON.parse(consoleSpy.mock.calls[0][0]);

      expect(entry).toMatchObject({
        level: "error",
        message: "Database unavailable",
        requestId: "test-request-id",
      });
    });
  });

  describe("Log Entry Integrity", () => {
    it("does not allow context fields to override standard log fields", () => {
      const consoleSpy = vi.spyOn(console, "info");

      logger.info("Original message", {
        level: "error",
        message: "Overridden message",
        timestamp: "invalid-timestamp",
      });

      const entry = JSON.parse(consoleSpy.mock.calls[0][0]);

      expect(entry.level).toBe("info");
      expect(entry.message).toBe("Original message");
      expect(new Date(entry.timestamp).toISOString()).toBe(
        entry.timestamp,
      );
    });
  });
});
