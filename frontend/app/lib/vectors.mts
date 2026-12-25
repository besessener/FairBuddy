import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

/** Mutation tests run in a copy of this folder, so the way up to the repository differs. */
function vectorFolder(from: string): string {
  const folder = join(from, "tests", "vectors");
  return existsSync(folder) ? folder : vectorFolder(dirname(from));
}
export const FOLDER = vectorFolder(process.cwd());

/** A file that the tests of the API read as well. */
export const readVectors = <T,>(name: string) =>
  JSON.parse(readFileSync(join(FOLDER, `${name}.json`), "utf8")) as T;
