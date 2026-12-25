import { readFileSync } from "node:fs";

import { exported, OUT } from "./files.mjs";

/** Loaded by browsers without modules only, which cannot run the app anyway. */
function legacy() {
  const html = readFileSync(`${OUT}index.html`, "utf8");
  return [...html.matchAll(/<script[^>]*>/gi)]
    .filter(([tag]) => /\snomodule/i.test(tag))
    .map(([tag]) => /_next\/[^"]+/.exec(tag)?.[0]);
}

export function precached() {
  const skipped = legacy();
  return exported().filter(
    (file) =>
      !/^(404|_not-found|badges|sw\.js)/.test(file) &&
      !/(^|\/)\.|\.map$/.test(file) &&
      !skipped.includes(file),
  );
}
