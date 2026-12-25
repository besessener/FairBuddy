import localFont from "next/font/local";

export const display = localFont({
  src: "./fonts/archivo/archivo-latin-wght-normal.woff2",
  weight: "100 900",
  variable: "--font-archivo",
  fallback: ["ui-sans-serif", "system-ui", "sans-serif"],
});

export const body = localFont({
  src: "./fonts/inter/inter-latin-wght-normal.woff2",
  weight: "100 900",
  variable: "--font-inter",
  preload: false,
  fallback: ["ui-sans-serif", "system-ui", "sans-serif"],
});

export const label = localFont({
  src: "./fonts/ibm-plex-mono/ibm-plex-mono-latin-500-normal.woff2",
  weight: "500",
  variable: "--font-plex-mono",
  preload: false,
  adjustFontFallback: false,
  fallback: ["ui-monospace", "monospace"],
});
