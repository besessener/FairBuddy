// Takes the source maps out of the site and into maps/, where the coverage of the browser tests finds them. What is
// left in out/ is what visitors get.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";

import { encodedMap, FlattenMap } from "@jridgewell/trace-mapping";

import { exported, OUT } from "./files.mjs";

const MAPS = new URL("../maps/", import.meta.url);
rmSync(MAPS, { recursive: true, force: true });
mkdirSync(MAPS);

const files = exported();
for (const file of files.filter((name) => /\.(js|css)$/.test(name))) {
  const code = readFileSync(OUT + file, "utf8");
  // The map has a name of its own.
  const link = /\n*\/[/*]# sourceMappingURL=([^\s*]+)(\*\/)?\s*$/.exec(code);
  if (!link) continue;
  writeFileSync(OUT + file, code.slice(0, link.index));
  if (file.endsWith(".css")) continue;

  const folder = file.slice(0, file.lastIndexOf("/") + 1);
  const map = JSON.parse(readFileSync(OUT + folder + link[1], "utf8"));
  // One part per module, and few tools can read that.
  const { mappings, ...flat } = encodedMap(new FlattenMap(map));
  writeFileSync(
    new URL(`${file.slice(folder.length)}.map`, MAPS),
    // `build-hints.mjs` has put one line in front.
    JSON.stringify({ ...flat, mappings: `;${mappings}` }),
  );
}
for (const file of files.filter((name) => name.endsWith(".map")))
  rmSync(OUT + file);
