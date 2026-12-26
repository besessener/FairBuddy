#!/usr/bin/env bash
# Description: Run Lighthouse against the site made by "build local"; options go to Lighthouse CI.

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../../frontend"

summary="reports/lighthouse-summary.md"
mkdir -p reports
printf '%s\n' '| Page | Performance | Largest content | Blocked | Shift |' '| --- | --- | --- | --- | --- |' > "$summary"

# Adds every page of the last run, the middle one when it was measured more than once.
summarize() {
  node <<'JS' >> "$summary"
const { readdirSync, readFileSync } = require("node:fs");
const pages = Object.groupBy(
  readdirSync(".lighthouseci")
    .filter((file) => /^lhr-.*\.json$/.test(file))
    .map((file) => JSON.parse(readFileSync(`.lighthouseci/${file}`, "utf8"))),
  ({ requestedUrl }) => requestedUrl,
);
for (const [url, reports] of Object.entries(pages)) {
  const score = ({ categories }) => categories.performance.score;
  const { configSettings, audits, ...report } = reports.toSorted((a, b) => score(a) - score(b))[reports.length >> 1];
  const values = ["largest-contentful-paint", "total-blocking-time", "cumulative-layout-shift"].map(
    (audit) => audits[audit].displayValue,
  );
  const { pathname, search } = new URL(url);
  const page = `\`${pathname}${search}\` ${configSettings.formFactor}`;
  console.log(`| ${[page, Math.round(score(report) * 100), ...values].join(" | ")} |`);
}
JS
}

# A page can be fast because it shows an error or still waits for data. Then the largest thing on
# it is no content, and its speed says nothing.
largest_is_content() {
  node <<'JS'
const { readdirSync, readFileSync } = require("node:fs");
const noContent =
  /skeleton|spinner|Loading|You're offline|went wrong|(could not|couldn't) |not found|not in this group|was deleted/i;
const reports = readdirSync(".lighthouseci").filter((file) => /^lhr-.*\.json$/.test(file));
if (reports.length === 0) throw new Error("Lighthouse left no report");
for (const file of reports) {
  const { finalDisplayedUrl, audits } = JSON.parse(readFileSync(`.lighthouseci/${file}`, "utf8"));
  const { items } = audits["lcp-breakdown-insight"].details;
  const element = items.find(({ type }) => type === "node");
  if (element && !noContent.test(`${element.nodeLabel} ${element.snippet}`)) continue;
  process.exitCode = 1;
  console.error(`${finalDisplayedUrl}: the largest element is ${element?.nodeLabel ?? "unknown"}`);
}
JS
}

# Every page is measured, also after one that is too slow.
status=0
for config in lighthouserc.json lighthouserc.all.json lighthouserc.desktop.json; do
  npm run lighthouse -- --config="$config" "$@" || status=1
  largest_is_content || status=1
  summarize || status=1
done
exit "$status"
