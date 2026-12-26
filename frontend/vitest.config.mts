import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["app/**/*.test.ts"],
    coverage: {
      // The logic. What people see runs in the browser tests, which measure it themselves.
      include: ["app/**/*.ts"],
      exclude: ["**/*.test.ts", "**/messages.ts"],
      reporter: ["text", "lcovonly"],
      reportsDirectory: "reports/coverage",
      thresholds: { statements: 95, branches: 93, functions: 95, lines: 95 },
    },
  },
});
