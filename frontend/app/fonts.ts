import localFont from "next/font/local";

const text = localFont({
  src: "./fonts/special-gothic/special-gothic-latin-wght-normal.woff2",
  weight: "400 700",
  variable: "--font-text",
  fallback: ["ui-sans-serif", "system-ui", "sans-serif"],
});

/** The signs of this font are small. Drawn larger from the same file, so nothing more is loaded. */
const signs = localFont({
  src: "./fonts/special-gothic/special-gothic-latin-wght-normal.woff2",
  weight: "400 700",
  variable: "--font-signs",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: "unicode-range", value: "U+2B, U+D7, U+F7, U+2212" },
    { prop: "size-adjust", value: "128%" },
    // As high as the text, so a line with a sign in it is no higher.
    { prop: "ascent-override", value: "78.5%" },
    { prop: "descent-override", value: "23%" },
    { prop: "line-gap-override", value: "0%" },
  ],
});

/** Archivo for the wordmark only, as in the other apps of nobuddy: just the letters of "FairBuddy", 1.3 kB. */
const wordmark = localFont({
  src: "./fonts/archivo/archivo-wordmark.woff2",
  weight: "700",
  variable: "--font-wordmark",
  fallback: ["ui-sans-serif", "system-ui", "sans-serif"],
});

/** For `<html>`. */
export const fonts = `${text.variable} ${signs.variable} ${wordmark.variable}`;
