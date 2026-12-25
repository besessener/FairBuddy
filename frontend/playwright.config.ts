import { defineConfig, devices } from "@playwright/test";

/** These need one browser only: they are about the app and its server, or use tools of Chromium. */
const CHROMIUM_ONLY = /(fullstack|performance|offline|update)\.spec\.ts/;

const launchOptions = { executablePath: process.env.CHROMIUM_PATH };

export default defineConfig({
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
  testDir: "./tests",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: [
    ["list"],
    ["junit", { outputFile: "results/junit.xml" }],
    ["html", { open: "never" }],
  ],
  use: {
    baseURL: "http://localhost:4173/FairBuddy/",
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "mobile",
      testIgnore: CHROMIUM_ONLY,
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
