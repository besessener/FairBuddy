import { defineConfig, devices } from "@playwright/test";

import { SITE } from "./tests/support/site";
import type { Options } from "./tests/support/test";

/**
 * One browser is enough: these are about the app and its server, or use tools of Chromium. The WebKit of the tests runs
 * on Linux, so what it says about offline, updates and push would not hold for an app installed on an iPhone.
 */
const CHROMIUM_ONLY =
  /(access|fullstack|passkeys|push|offline|update)\.spec\.ts/;
/** Whatever runs beside it makes the page slower, so it has a project, and in CI a run, of its own. */
const SPEED = /performance\.spec\.ts/;
/** What also has to work with a finger, on the layout of a phone. The rest sets its own sizes. */
const ON_PHONES =
  /(journeys|passkeys|photo|split|settle|views|resilience)\.spec\.ts/;

const launchOptions = { executablePath: process.env.CHROMIUM_PATH };

export default defineConfig<Options>({
  // The built site as its host serves it: run `./buddy.sh frontend build local` first.
  webServer: [
    {
      command: "npm run serve",
      url: SITE.href,
      reuseExistingServer: !process.env.CI,
    },
    {
      command: "./buddy.sh service start",
      cwd: "..",
      port: 4174,
      reuseExistingServer: !process.env.CI,
    },
    {
      // Another one for the tests that limit the number of accounts, see `tests/support/access.ts`.
      command: "./buddy.sh service start",
      cwd: "..",
      env: { LOCAL_API_PORT: "4175" },
      port: 4175,
      reuseExistingServer: !process.env.CI,
    },
  ],
  globalSetup: process.env.COVERAGE && "./tests/support/coverage.ts",
  testDir: "./tests",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  // The second try is there for its trace: a race that shows only sometimes is a mistake, too.
  retries: process.env.CI ? 1 : 0,
  failOnFlakyTests: !!process.env.CI,
  workers: process.env.CI ? 2 : undefined,
  reporter: [
    ["list"],
    ["junit", { outputFile: "results/junit.xml" }],
    ["html", { open: "never" }],
  ],
  use: {
    baseURL: SITE.href,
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
      testIgnore: SPEED,
      use: { ...devices["Desktop Chrome"], launchOptions },
    },
    {
      name: "speed",
      testMatch: SPEED,
      workers: 1,
      use: { ...devices["Desktop Chrome"], launchOptions },
    },
    {
      name: "firefox",
      testIgnore: [CHROMIUM_ONLY, SPEED],
      use: { ...devices["Desktop Firefox"] },
    },
    {
      name: "webkit",
      testIgnore: [CHROMIUM_ONLY, SPEED],
      use: { ...devices["Desktop Safari"] },
    },
    {
      // The layout of a phone in the engine of an iPhone. Its keyboard and its installed apps are not in there.
      name: "iphone",
      testMatch: ON_PHONES,
      testIgnore: CHROMIUM_ONLY,
      use: { ...devices["iPhone 15"] },
    },
  ],
});
