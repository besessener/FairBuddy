// Serves out/ the way GitHub Pages does: under the base path, compressed, cached for ten minutes.
import { readFile, stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { gzipSync } from "node:zlib";

import { OUT } from "./files.mjs";

const { port, pathname } = new URL(
  process.env.PAGES_BASE_URL || "http://localhost:4173/FairBuddy",
);
const base = pathname.replace(/\/$/, "");

const TYPES = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
};
const COMPRESSED = /\.(css|html|js|json|svg|txt|webmanifest)$/;

async function send(response, status, file) {
  const content = await readFile(file);
  const zip = COMPRESSED.test(file);
  response.writeHead(status, {
    "content-type": TYPES[extname(file)] ?? "application/octet-stream",
    "cache-control": "max-age=600",
    ...(zip && { "content-encoding": "gzip" }),
  });
  response.end(zip ? gzipSync(content) : content);
}

async function answer(request, response) {
  const url = new URL(request.url, "http://localhost");
  const path = decodeURIComponent(url.pathname);
  if (path === base) {
    return response.writeHead(301, { location: `${base}/` }).end();
  }
  if (!path.startsWith(`${base}/`)) {
    return response.writeHead(404).end("Not found");
  }

  const file = join(OUT, normalize(path.slice(base.length)));
  const found = await stat(file).catch(() => null);
  if (found?.isDirectory() && !path.endsWith("/")) {
    const location = `${url.pathname}/${url.search}`;
    return response.writeHead(301, { location }).end();
  }
  const page = found?.isDirectory() ? join(file, "index.html") : file;
  const exists = await stat(page).catch(() => null);
  if (exists) await send(response, 200, page);
  else await send(response, 404, join(OUT, "404.html"));
}

createServer((request, response) => {
  answer(request, response).catch((error) => {
    console.error(error);
    response.writeHead(500).end();
  });
}).listen(Number(port) || 4173, () => {
  console.log(`http://localhost:${Number(port) || 4173}${base}/`);
});
