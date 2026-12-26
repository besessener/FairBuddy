// Writes out/sw.js: the worker from sw/worker.js with the list of files to keep offline.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

import { precached } from "./precache.mjs";
import { OUT } from "./files.mjs";

const worker = readFileSync(
  new URL("../sw/worker.js", import.meta.url),
  "utf8",
);
const files = precached();

const hash = createHash("sha256").update(worker);
for (const file of files) hash.update(file).update(readFileSync(OUT + file));

const constants = {
  VERSION: hash.digest("hex").slice(0, 16),
  // The address of a page is its folder.
  FILES: files.map((file) => file.replace(/(^|\/)index\.html$/, "$1") || "./"),
};
writeFileSync(
  `${OUT}sw.js`,
  Object.entries(constants)
    .map(([name, value]) => `const ${name} = ${JSON.stringify(value)};\n`)
    .join("") + worker,
);
