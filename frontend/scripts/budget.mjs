// Fails the build when a page or a chunk grows beyond its budget (gzip, in kB of 1000 bytes).
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

import { exported, OUT } from "./files.mjs";
import { importsOf, precached, scriptsOf } from "./precache.mjs";

const SCRIPTS = {
  "index.html": 155,
  "privacy/index.html": 155,
  "404.html": 155,
  "login/index.html": 165,
  "join/index.html": 165,
  "allow/index.html": 165,
  "group/index.html": 200,
};
/** Framework 142, data layer 25, frame 17; the rest is for the screen. */
const OTHER_SCRIPTS = 195;
const HTML = 12;
const CSS = 14;
const FONTS = 36;
const PRECACHE = 550;
/** All files that a page loads on top at 64rem and wider; recognised by the test id of the table. */
const DESKTOP = { marker: "ledger-root", limit: 45 };
/** These fetch the data layer with it, once somebody has signed in. */
const BEFORE_APP = { pages: ["login/index.html", "join/index.html"], more: 25 };
/** Every other file that is loaded later. Smaller files would mean more requests, see `turbopackChunking`. */
const LAZY = 18;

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

const fontsOf = (html) =>
  [...html.matchAll(/<link[^>]*as="font"[^>]*>/gi)].map(
    ([tag]) => /_next\/[^"]+/.exec(tag)[0],
  );

const files = exported();
/** Browsers without modules load this; they cannot run the app. */
const LEGACY = /_next\/[^"]+/.exec(
  /<script[^>]*\snomodule[^>]*>/i.exec(read("index.html").toString())[0],
)[0];
const first = new Set();
const desktop = new Set();
for (const page of files.filter((file) =>
  /^(404|(.+\/)?index)\.html$/.test(file),
)) {
  if (/^(404|_not-found)\//.test(page)) continue;
  const scripts = scriptsOf(page);
  scripts.forEach((file) => first.add(file));
  check(`JS ${page}`, sum(scripts), SCRIPTS[page] ?? OTHER_SCRIPTS);
  const added = scripts
    .flatMap(importsOf)
    .find((files) => files.some((file) => read(file).includes(DESKTOP.marker)))
    ?.filter((file) => !scripts.includes(file));
  if (added) {
    added.forEach((file) => desktop.add(file));
    const more = BEFORE_APP.pages.includes(page) ? BEFORE_APP.more : 0;
    check(`Desktop ${page}`, sum(added), DESKTOP.limit + more);
  }
  check(`HTML ${page}`, size(page), HTML);
  check(`Fonts ${page}`, sum(fontsOf(read(page).toString())), FONTS);
}

if (desktop.size === 0) throw new Error("No page loads the desktop part");
files
  .filter(
    (file) =>
      /^_next\/static\/chunks\/.+\.js$/.test(file) &&
      !first.has(file) &&
      !desktop.has(file) &&
      file !== LEGACY,
  )
  .toSorted((a, b) => size(b) - size(a))
  .forEach((file) => check(`Lazy ${file}`, size(file), LAZY));
check("CSS", sum(files.filter((file) => file.endsWith(".css"))), CSS);
check("Precache", sum(precached()), PRECACHE);

const over = results.filter(({ actual, limit }) => actual > limit);
for (const { name, actual, limit } of results) {
  const mark = actual > limit ? "OVER" : "ok  ";
  console.log(
    `${mark} ${actual.toFixed(1).padStart(6)} / ${limit} kB  ${name}`,
  );
}
if (over.length > 0) process.exit(1);
