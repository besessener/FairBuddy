import type { NextConfig } from "next";

const pagesUrl = process.env.PAGES_BASE_URL;
const basePath = pagesUrl ? new URL(pagesUrl).pathname.replace(/\/$/, "") : "";

const nextConfig: NextConfig = {
  output: "export",
  basePath,
  trailingSlash: true,
  // Only where a component says "use memo": compiled code is a fifth larger, and most screens are small.
  reactCompiler: { compilationMode: "annotation" },
  // `next dev` would write an AGENTS.md into the repository.
  agentRules: false,
  experimental: {
    agentUpgrade: false,
    turbopackRustReactCompiler: true,
    // Measured with `scripts/budget.mjs`: larger numbers mean fewer requests, but put shared code into several files.
    turbopackChunking: { minChunkSize: 10_000, requestCost: 8_000 },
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
