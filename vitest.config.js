import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.js"],

    exclude: [
      "**/node_modules/**",
      "**/dist/**",
    ],

    setupFiles: ["./src/tests/setup/dns.js"],

    pool: "threads",
    maxWorkers: 1,
    minWorkers: 1,

    testTimeout: 15000,
    hookTimeout: 30000,
  },
});
