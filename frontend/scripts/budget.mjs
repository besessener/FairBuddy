// Fails the build when a page or a chunk grows beyond its budget (gzip, in kB of 1000 bytes).
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

import { exported, OUT } from "./files.mjs";
import { precached } from "./precache.mjs";

const SCRIPTS = {
  "index.html": 155,
  "privacy/index.html": 155,
  "404.html": 155,
  "login/index.html": 165,
  "join/index.html": 165,
  "group/index.html": 200,
};
/** Framework 142, data layer 25, frame 17; the rest is for the screen. */
const OTHER_SCRIPTS = 195;
const HTML = 12;
const CSS = 14;
const FONTS = 36;
const PRECACHE = 550;
/** Loaded at 64rem and wider; recognised by the test id of its table. */
const DESKTOP = { marker: "ledger-root", limit: 25 };
/** The largest of the other lazy chunks is the editor. */
const EDITOR = 15;
const LAZY = 10;

const read = (file) => readFileSync(OUT + file);
/** Fonts and pictures are compressed already. */
const size = (file) => {
  const content = read(file);
  const packed = /\.(woff2|png|webp)$/.test(file);
  return (packed ? content.length : gzipSync(content).length) / 1000;
};
const sum = (files) =>
  [...new Set(files)].reduce((total, file) => total + size(file), 0);

const results = [];
const check = (name, actual, limit) => results.push({ name, actual, limit });

/** Files named by the tags of a page. */
function linked(html, tag, keep = () => true) {
  return [...html.matchAll(new RegExp(`<${tag}[^>]*>`, "gi"))]
    .filter(([text]) => keep(text))
    .map(([text]) => /_next\/[^"]+/.exec(text)?.[0])
    .filter(Boolean);
}

const files = exported();
const first = new Set();
for (const page of files.filter((file) =>
  /^(404|(.+\/)?index)\.html$/.test(file),
)) {
  if (/^(404|_not-found)\//.test(page)) continue;
  const html = read(page).toString();
  const scripts = linked(html, "script", (tag) => !/\snomodule/i.test(tag));
  scripts.forEach((file) => first.add(file));
  check(`JS ${page}`, sum(scripts), SCRIPTS[page] ?? OTHER_SCRIPTS);
  check(`HTML ${page}`, size(page), HTML);
  check(
    `Fonts ${page}`,
    sum(linked(html, "link", (tag) => tag.includes('as="font"'))),
    FONTS,
  );
}

const cached = precached();
const chunks = cached.filter(
  (file) => file.endsWith(".js") && !first.has(file),
);
const [desktop, lazy] = [true, false].map((wanted) =>
  chunks
    .filter((file) => read(file).includes(DESKTOP.marker) === wanted)
    .toSorted((a, b) => size(b) - size(a)),
);
check("Desktop chunk", sum(desktop), DESKTOP.limit);
lazy.forEach((file, rank) =>
  check(`Lazy ${file}`, size(file), rank === 0 ? EDITOR : LAZY),
);
check("CSS", sum(files.filter((file) => file.endsWith(".css"))), CSS);
check("Precache", sum(cached), PRECACHE);

const over = results.filter(({ actual, limit }) => actual > limit);
for (const { name, actual, limit } of results) {
  const mark = actual > limit ? "OVER" : "ok  ";
  console.log(
    `${mark} ${actual.toFixed(1).padStart(6)} / ${limit} kB  ${name}`,
  );
}
if (over.length > 0) process.exit(1);
