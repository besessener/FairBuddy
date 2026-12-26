// GitHub Pages sends no headers of ours, so the policy goes into every HTML file, before anything
// that it has to cover.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

import { exported, OUT } from "./files.mjs";
// First, because it adds scripts that the policy has to allow.
import "./build-hints.mjs";

const RATES = "https://api.frankfurter.dev";

const originOf = (url) => (url ? [new URL(url).origin] : []);
const api = originOf(process.env.NEXT_PUBLIC_API_URL);
const auth = originOf(process.env.NEXT_PUBLIC_AUTH_URL);
const images = originOf(process.env.NEXT_PUBLIC_IMAGES_URL);

function policy(html) {
  const inline = html.matchAll(
    /<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g,
  );
  const hashes = [...inline].map(
    ([, code]) =>
      `'sha256-${createHash("sha256").update(code).digest("base64")}'`,
  );
  return Object.entries({
    "default-src": ["'none'"],
    "script-src": ["'self'", ...hashes],
    "style-src": ["'self'", "'unsafe-inline'"],
    "font-src": ["'self'"],
    "img-src": ["'self'", "blob:", "data:", ...images],
    "connect-src": ["'self'", ...api, ...auth, ...images, RATES],
    "manifest-src": ["'self'"],
    "worker-src": ["'self'"],
    "base-uri": ["'none'"],
    "form-action": ["'self'"],
  })
    .map(([name, values]) => [name, ...new Set(values)].join(" "))
    .join("; ");
}

for (const file of exported().filter((name) => name.endsWith(".html"))) {
  const html = readFileSync(OUT + file, "utf8");
  const head =
    `<meta http-equiv="Content-Security-Policy" content="${policy(html)}"/>` +
    `<meta name="referrer" content="strict-origin-when-cross-origin"/>`;
  const start = /<head[^>]*>(<meta charSet="utf-8"\/>)?/i;
  if (!start.test(html)) throw new Error(`No <head> in ${file}`);
  writeFileSync(
    OUT + file,
    html.replace(start, (match) => match + head),
  );
}
