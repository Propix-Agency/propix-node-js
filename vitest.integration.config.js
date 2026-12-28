import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.integration.test.js"],

    exclude: ["**/node_modules/**", "**/dist/**"],

    setupFiles: ["./src/tests/setup/dns.js"],

    pool: "threads",
    maxWorkers: 1,
    minWorkers: 1,

    testTimeout: 30000,
    hookTimeout: 30000,
  },
});
