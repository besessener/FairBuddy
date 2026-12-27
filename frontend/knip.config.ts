import type { KnipConfig } from "knip";

/** `--strict` looks at what visitors load, and so finds what only tests still use. */
const strict = process.argv.includes("--strict");

const config: KnipConfig = {
  entry: [
    // Playwright gets it as text, and only when it counts.
    "tests/support/coverage.ts",
    // What `scripts/frontend/build.sh` calls.
    "scripts/{budget,build-csp,build-maps,build-sw}.mjs",
  ],
  project: [
    "**/*.{js,mjs,ts,mts,tsx,css}!",
    "!app/**/*.{test.ts,mts}!",
    // The build makes the service worker out of `sw/worker.js`.
    "!{scripts,sw,tests}/**!",
  ],
  // An export for tests is fine as long as its own file needs it too.
  ignoreExportsUsedInFile: strict,
  // Gone after the build, unlike everything else that the site imports.
  ignoreDependencies: strict ? ["tailwindcss"] : [],
  rules: { cycles: "error" },
  treatConfigHintsAsErrors: true,
};

export default config;
