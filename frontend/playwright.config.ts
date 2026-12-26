import { defineConfig, devices } from "@playwright/test";

import type { Options } from "./tests/support/test";

/** One browser is enough: these are about the app and its server, or use tools of Chromium. */
const CHROMIUM_ONLY =
  /(fullstack|passkeys|performance|push|offline|update)\.spec\.ts/;
/** What also has to work with a finger, on the layout of a phone. The rest sets its own sizes. */
const ON_PHONES =
  /(journeys|passkeys|photo|split|settle|views|resilience)\.spec\.ts/;

const launchOptions = { executablePath: process.env.CHROMIUM_PATH };

export default defineConfig<Options>({
  // The built site as GitHub Pages serves it: run `./buddy.sh frontend build local` first.
  webServer: [
    {
      command: "npm run serve",
      url: "http://localhost:4173/FairBuddy/",
      reuseExistingServer: !process.env.CI,
    },
    {
      command: "./buddy.sh service start",
      cwd: "..",
      port: 4174,
      reuseExistingServer: !process.env.CI,
    },
  ],
  globalSetup: process.env.COVERAGE && "./tests/support/coverage.ts",
  testDir: "./tests",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: [
    ["list"],
    ["junit", { outputFile: "results/junit.xml" }],
    ["html", { open: "never" }],
  ],
  use: {
    baseURL: "http://localhost:4173/FairBuddy/",
    locale: "en-US",
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "mobile",
      testMatch: ON_PHONES,
      use: { ...devices["Pixel 7"], launchOptions },
    },
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"], launchOptions },
    },
    {
      name: "firefox",
      testIgnore: CHROMIUM_ONLY,
      use: { ...devices["Desktop Firefox"] },
    },
    {
      name: "webkit",
      testIgnore: CHROMIUM_ONLY,
      use: { ...devices["Desktop Safari"] },
    },
  ],
});
