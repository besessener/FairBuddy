import type { NextConfig } from "next";

const pagesUrl = process.env.PAGES_BASE_URL;
const basePath = pagesUrl ? new URL(pagesUrl).pathname.replace(/\/$/, "") : "";

const nextConfig: NextConfig = {
  output: "export",
  basePath,
  trailingSlash: true,
  reactCompiler: true,
  // `next dev` would write an AGENTS.md into the repository.
  agentRules: false,
  experimental: {
    agentUpgrade: false,
    turbopackRustReactCompiler: true,
    // Fewer, larger files compress better: 3 kB less on every page of the app.
    turbopackChunking: { minChunkSize: 60_000 },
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
