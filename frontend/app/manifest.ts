import type { MetadataRoute } from "next";

import { withBasePath } from "./lib/basePath";

export const dynamic = "force-static";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: withBasePath("/"),
    scope: withBasePath("/"),
    start_url: withBasePath("/groups/"),
    name: "FairBuddy",
    short_name: "FairBuddy",
    description: "Split expenses with friends.",
    display: "standalone",
    // Android paints the strip under an installed app in this colour, whatever the theme. Dark is calm below both.
    background_color: "#0a0a0b",
    theme_color: "#0a0a0b",
    categories: ["finance", "lifestyle"],
    icons: [
      {
        src: withBasePath("/icon-192.png"),
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: withBasePath("/icon-512.png"),
        sizes: "512x512",
        type: "image/png",
      },
      {
        src: withBasePath("/icon-maskable-512.png"),
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    shortcuts: [
      {
        name: "Add expense",
        url: withBasePath("/groups/?new=1"),
        icons: [{ src: withBasePath("/icon-192.png"), sizes: "192x192" }],
      },
    ],
  };
}
