import { createHash } from "node:crypto";
import { globSync } from "node:fs";

/** "2/8" is the second of eight parts. The name of a file decides, so it stays in its part. */
const [part, parts] = (process.env.MUTATION_PART || "1/1")
  .split("/")
  .map(Number);
if (!(part >= 1 && part <= parts)) {
  throw new Error(`There is no part ${process.env.MUTATION_PART}.`);
}

const files = globSync("app/**/*.ts", {
  exclude: ["**/*.test.ts", "**/messages.ts"],
});
const partOf = (file) =>
  (createHash("sha1").update(file).digest().readUInt32BE() % parts) + 1;

const config = {
  testRunner: "vitest",
  mutate: files.filter((file) => partOf(file) === part),
  reporters: ["clear-text", "progress", "html", "json"],
  incremental: true,
  incrementalFile: "reports/stryker-incremental.json",
  thresholds: { break: 80 },
};

export default config;
