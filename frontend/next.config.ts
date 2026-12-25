import type { NextConfig } from "next";

const pagesUrl = process.env.PAGES_BASE_URL;
const basePath = pagesUrl ? new URL(pagesUrl).pathname.replace(/\/$/, "") : "";

const nextConfig: NextConfig = {
  output: "export",
  basePath,
  trailingSlash: true,
  // For the coverage of the browser tests. `scripts/build-maps.mjs` takes them out of the site again.
  productionBrowserSourceMaps: process.env.SOURCE_MAPS === "true",
  // Only where a component says "use memo": compiled code is a fifth larger, and most screens are small.
  reactCompiler: { compilationMode: "annotation" },
  // `next dev` would write an AGENTS.md into the repository.
  agentRules: false,
  experimental: {
    agentUpgrade: false,
    turbopackRustReactCompiler: true,
    // Fewer, larger files: measured with Lighthouse, a group shows its content 140 ms earlier, the editor 380. Even
    // larger ones gain nothing and put shared code into too many files. `scripts/budget.mjs` watches the sizes.
    turbopackChunking: { minChunkSize: 20_000, requestCost: 4_000 },
  },
  env: {
    NEXT_PUBLIC_BASE_PATH: basePath,
    NEXT_PUBLIC_VERSION: process.env.NEXT_PUBLIC_VERSION || "dev",
    NEXT_PUBLIC_SUPPORT_URL:
      process.env.NEXT_PUBLIC_SUPPORT_URL ||
      "https://github.com/nobuddyorg/FairBuddy/issues",
  },
};

export default nextConfig;
