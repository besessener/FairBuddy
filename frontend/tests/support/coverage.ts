import { existsSync, readFileSync } from "node:fs";

import type { Page } from "@playwright/test";
import MCR from "monocart-coverage-reports";

/** What the tests of `./buddy.sh frontend coverage` have to run at least, in percent. */
const LEAST = { statements: 80, branches: 68, functions: 78, lines: 85 };

const report = MCR({
  name: "Browser tests",
  outputDir: "reports/browser-coverage",
  reports: ["v8", "console-summary", "markdown-summary", "lcovonly"],
  entryFilter: "**/_next/static/chunks/**",
  sourceFilter: "**/app/**",
  sourcePath: (path) => path.replace(/^.*?(?=app\/)/, ""),
});

/** The site comes without source maps, as visitors get it. The build has put them aside. */
function mapOf(url: string): unknown {
  const file = `maps/${new URL(url).pathname.split("/").at(-1)}.map`;
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : undefined;
}

/** Notes which code a page runs. Returns the function that ends it. */
export async function cover(page: Page): Promise<() => Promise<void>> {
  const start = () => page.coverage.startJSCoverage();
  const stop = async () => {
    // A test that closes the page itself takes the counts along.
    if (page.isClosed()) return;
    const entries = await page.coverage.stopJSCoverage();
    const known = entries.map((entry) => ({
      ...entry,
      sourceMap: mapOf(entry.url),
    }));
    if (known.length > 0) await report.add(known);
  };
  // The counts of a page are gone with the next one.
  for (const name of ["goto", "reload"] as const) {
    const go = page[name].bind(page) as (...args: unknown[]) => unknown;
    Object.assign(page, {
      [name]: async (...args: unknown[]) => {
        await stop();
        await start();
        return go(...args);
      },
    });
  }
  await start();
  return stop;
}

/** Around the whole run: throws away what an earlier one has left, and in the end checks the limits. */
export default function measure(): () => Promise<void> {
  report.cleanCache();
  return async () => {
    const results = await report.generate();
    if (!results) throw new Error("The browser tests ran no code of the site.");
    if (process.env.COVERAGE !== "all") return;
    const missed = Object.entries(LEAST).flatMap(([name, least]) => {
      const { pct } = results.summary[name as keyof typeof LEAST];
      return Number(pct) < least ? [`${name}: ${pct} % of ${least} %`] : [];
    });
    if (missed.length > 0)
      throw new Error(`The browser tests cover too little: ${missed.join()}`);
  };
}
