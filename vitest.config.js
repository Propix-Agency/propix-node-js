import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/tests/**/*.test.js"],

    exclude: [
      "**/node_modules/**",
      "**/dist/**",
      "src/tests/geographic.integration.test.js",
    ],

    pool: "threads",
    maxWorkers: 1,
    minWorkers: 1,
  },
});
