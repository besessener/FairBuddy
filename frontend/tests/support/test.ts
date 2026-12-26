import {
  test as base,
  type BrowserContext,
  type BrowserContextOptions,
  expect,
  type Page,
  type TestInfo,
} from "@playwright/test";

import type { Prefs } from "../../app/lib/prefs";
import { App } from "./app";
import { cover } from "./coverage";

export { expect };

const KNOWN_HOSTS = ["localhost", "api.frankfurter.dev"];
/** One rate for every pair and day, so that converted amounts can be computed. */
const RATE = 0.8;

/** A request without an answer: the connection is off or cut. Each engine has words of its own. */
export const UNANSWERED =
  /ERR_(INTERNET_DISCONNECTED|FAILED|CONNECTION_RESET)|CORS request did not succeed|WebKit encountered an internal error/;

/** Everything a browser complains about fails the test, unless the test has said what it expects. */
class Watch {
  private readonly problems: string[] = [];
  private readonly expected: RegExp[] = [
    // Safari does not know it and needs it less: there the keyboard lies above the page.
    /Viewport argument key "interactive-widget" not recognized/,
  ];

  /** The browser itself reports failed requests. Name those that the test causes. */
  allow(...texts: RegExp[]): void {
    this.expected.push(...texts);
  }

  async guard(context: BrowserContext): Promise<void> {
    await context.route("https://api.frankfurter.dev/**", (route) => {
      const date = new URL(route.request().url()).searchParams.get("date");
      return route.fulfill({
        headers: { "access-control-allow-origin": "*" },
        json: [{ date, rate: RATE }],
      });
    });
    await context.addInitScript(() =>
      addEventListener(
        "securitypolicyviolation",
        ({ violatedDirective, blockedURI }) =>
          console.error(`CSP: ${violatedDirective} blocks ${blockedURI}`),
      ),
    );
    context.on("console", (message) => {
      if (message.type() !== "error") return;
      this.problems.push(`${message.text()} (${message.location().url})`);
    });
    context.on("weberror", (error) =>
      this.problems.push(String(error.error().stack)),
    );
    context.on("request", (request) => {
      const { hostname, protocol } = new URL(request.url());
      if (!protocol.startsWith("http") || KNOWN_HOSTS.includes(hostname))
        return;
      this.problems.push(`Request to an unknown host: ${request.url()}`);
    });
  }

  check(): void {
    const unexpected = this.problems.filter(
      (problem) => !this.expected.some((text) => text.test(problem)),
    );
    expect(unexpected, "The browser reported").toEqual([]);
  }
}

export interface Options {
  /** With the service worker, as people have it. Most tests do without, because it first fetches the whole app. */
  worker: boolean;
}

/** Another browser with its own storage: a second person or device. */
export type Device = (options?: BrowserContextOptions) => Promise<App>;

interface Fixtures extends Options {
  watch: Watch;
  app: App;
  device: Device;
}

const withoutWorker = (context: BrowserContext) =>
  context.addInitScript(() =>
    Object.defineProperty(navigator, "serviceWorker", {
      value: undefined,
      configurable: true, // see `pretendPush`
    }),
  );

/** Only `./buddy.sh frontend coverage` asks for it. It slows pages down, so the speed is measured without. */
const covered = (page: Page, { file }: TestInfo) =>
  process.env.COVERAGE && !file.endsWith("performance.spec.ts")
    ? cover(page)
    : () => Promise.resolve();

export const test = base.extend<Fixtures>({
  worker: [false, { option: true }],
  watch: [
    async ({}, provide) => {
      const watch = new Watch();
      await provide(watch);
      watch.check();
    },
    { auto: true },
  ],
  context: async ({ context, watch, worker }, provide) => {
    await watch.guard(context);
    if (!worker) await withoutWorker(context);
    await provide(context);
  },
  page: async ({ page }, provide, info) => {
    const stop = await covered(page, info);
    await provide(page);
    await stop();
  },
  app: async ({ page }, provide) => provide(new App(page)),
  device: async ({ browser, watch, worker }, provide, info) => {
    const opened: BrowserContext[] = [];
    const stops: (() => Promise<void>)[] = [];
    await provide(async (options) => {
      const context = await browser.newContext(options);
      opened.push(context);
      await watch.guard(context);
      if (!worker) await withoutWorker(context);
      const page = await context.newPage();
      stops.push(await covered(page, info));
      return new App(page);
    });
    await Promise.all(stops.map((stop) => stop()));
    await Promise.all(opened.map((context) => context.close()));
  },
});

/** A window of the given size, for tests that are about sizes. */
export const PHONE = { width: 390, height: 844 };
export const DESKTOP = { width: 1440, height: 900 };

/** Starts with these values in the storage of the site. A script would write them again on every page. */
export function stored(
  values: Record<string, unknown>,
  origin = "http://localhost:4173",
) {
  const localStorage = Object.entries(values).map(([name, value]) => ({
    name,
    value: typeof value === "string" ? value : JSON.stringify(value),
  }));
  return {
    cookies: [],
    origins: [{ origin, localStorage }],
  };
}
export const TRIAL = stored({ "fairbuddy.mode": "trial" });

/** Waits until nothing moves: the end of every transition that has started. */
export function settled(page: Page): Promise<unknown> {
  return page.evaluate(() =>
    Promise.allSettled(
      document
        .getAnimations()
        .filter((animation) => animation.effect?.getTiming().iterations === 1)
        .map((animation) => animation.finished),
    ),
  );
}

/** Waits until a page that was just opened has everything: parts of it are loaded when they are needed. */
export function complete(page: Page): Promise<void> {
  return page.evaluate(
    (quietMs) =>
      new Promise<void>((resolve) => {
        let timer = setTimeout(resolve, quietMs);
        new MutationObserver(() => {
          clearTimeout(timer);
          timer = setTimeout(resolve, quietMs);
        }).observe(document, { childList: true, subtree: true });
      }),
    150,
  );
}

/** Changes theme or language in the open page, as another tab with the settings does. */
export async function setPrefs(
  page: Page,
  prefs: Partial<Prefs>,
): Promise<void> {
  await page.evaluate((prefs) => {
    const key = "fairbuddy.prefs";
    const stored = JSON.parse(localStorage.getItem(key) ?? "{}") as object;
    localStorage.setItem(key, JSON.stringify({ ...stored, ...prefs }));
    dispatchEvent(new StorageEvent("storage", { key }));
  }, prefs);
  await settled(page);
}
