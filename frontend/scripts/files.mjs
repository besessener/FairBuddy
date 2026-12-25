import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const OUT = fileURLToPath(new URL("../out/", import.meta.url));

/** All files of the export, relative to `out/`, in a stable order. */
export function exported() {
  return readdirSync(OUT, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) =>
      `${entry.parentPath}/${entry.name}`
        .replaceAll("//", "/")
        .slice(OUT.length),
    )
    .toSorted();
}
