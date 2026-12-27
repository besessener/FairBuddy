import type { Page } from "@playwright/test";

import { playAccess, ROOM } from "./support/access";
import { largeBackup } from "./support/backup";
import { demo } from "./support/demo";
import { complete, DESKTOP, expect, PHONE, test, TRIAL } from "./support/test";

const ENTRIES = 1000;
/** Up to here browsers call the answer to a tap good. */
const SLOWEST_ANSWER_MS = 200;
/** The way back to a long list: a second and more when the browser lays out every row again. */
const LONGEST_TASK_MS = 700;
const LARGEST_SHIFT = 0.02;
/** A cheap phone is about that much slower than the machine that runs the tests. */
const SLOWER = 4;

interface Measured {
  doing: string;
  slow: string[];
  /** The longest time in which nothing else could happen. */
  longest: number;
  shift: number;
}

/** Starts to measure how long the page takes to answer, and how far things jump on their own. */
const measure = (page: Page) =>
  page.evaluate(async (limit) => {
    const measured: Measured = { doing: "", slow: [], longest: 0, shift: 0 };
    Object.assign(window, { measured });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        const { name, duration, interactionId } =
          entry as PerformanceEventTiming & { interactionId: number };
        // Without a number it is no tap and no key, but a pointer that passes by.
        if (!interactionId || duration <= limit) continue;
        measured.slow.push(`${measured.doing}: ${name} ${duration} ms`);
      }
    }).observe({ type: "event" });
    new PerformanceObserver((list) => {
      const tasks = list.getEntries().map(({ duration }) => duration);
      measured.longest = Math.max(measured.longest, ...tasks);
    }).observe({ type: "longtask" });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        const shift = entry as PerformanceEntry & {
          value: number;
          hadRecentInput: boolean;
        };
        if (!shift.hadRecentInput) measured.shift += shift.value;
      }
    }).observe({ type: "layout-shift", buffered: true });
    // What has already happened is handed over with the next frames.
    await new Promise((resolve) => setTimeout(resolve, 100));
  }, SLOWEST_ANSWER_MS);

const result = (page: Page) =>
  page.evaluate(() => (window as unknown as { measured: Measured }).measured);

/** Does it and waits until it is painted, so that a slow answer gets the right name. */
async function doing(
  page: Page,
  name: string,
  act: () => Promise<unknown>,
): Promise<void> {
  await page.evaluate((name) => {
    (window as unknown as { measured: Measured }).measured.doing = name;
  }, name);
  await act();
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        requestAnimationFrame(() => setTimeout(resolve, 100));
      }),
  );
}

/** The list grows while somebody scrolls. */
async function showAll(page: Page): Promise<void> {
  const rows = page.getByRole("main").locator("[data-entry]");
  await expect(async () => {
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    expect(await rows.count()).toBeGreaterThan(ENTRIES);
  }).toPass({ intervals: [50], timeout: 60_000 });
}

test.describe("a group with a thousand entries", () => {
  test.use({ storageState: TRIAL });

  for (const [size, viewport] of [
    ["phone", PHONE],
    ["desktop", DESKTOP],
  ] as const) {
    test(`answers in time on a ${size}`, async ({ app, page }) => {
      test.slow();
      await page.setViewportSize(viewport);
      await app.open("settings/");
      await app.giveFile(app.press("Restore a backup"), {
        name: "large.json",
        mimeType: "application/json",
        buffer: Buffer.from(JSON.stringify(largeBackup(ENTRIES))),
      });
      await app.press("Restore 1 group", app.dialog).click();
      await expect(page.getByText("1 group restored").first()).toBeVisible({
        timeout: 30_000,
      });
      await app.goToGroup("Large flat");
      await page.reload();
      await expect(
        page.getByRole("link", { name: /^Pizza/ }).first(),
      ).toBeVisible();

      const session = await page.context().newCDPSession(page);
      await session.send("Emulation.setCPUThrottlingRate", { rate: SLOWER });
      await measure(page);

      const { isPhone } = app;
      const search = page.getByRole("searchbox", { name: /^Search/ });
      if (isPhone)
        await doing(page, "open the search", async () =>
          app.press("Search").click(),
        );
      await doing(page, "search", async () => {
        await search.pressSequentially("taxi 1", { delay: 60 });
        await expect(app.entry("Pizza 996")).toBeHidden();
      });
      await search.fill("");
      if (isPhone)
        await doing(page, "close the search", async () =>
          app.press("Back").click(),
        );
      await doing(page, "open the editor", async () => app.newExpense.click());
      await doing(page, "type the amount", async () => app.typeAmount("48.60"));
      await doing(page, "type the title", async () =>
        app.title.pressSequentially("Pizza", { delay: 60 }),
      );
      await doing(page, "save", async () => {
        await app.save.click();
        await expect(app.message).toContainText("Added.");
      });
      if (isPhone) {
        await doing(page, "balances", async () => app.choose("Balances"));
        await doing(page, "expenses", async () => app.choose("Expenses"));
      } else {
        const all = page.getByRole("checkbox", { name: "Select all" });
        await doing(page, "select all", async () => all.click());
        await doing(page, "select none", async () => all.click());
      }

      const { slow } = await result(page);
      expect(slow).toEqual([]);

      if (!isPhone) return;
      await showAll(page);
      const ways: number[] = [];
      for (let k = 0; k < 3; k++) {
        await app.openEntry("Pizza 996");
        await page.evaluate(() => {
          (window as unknown as { measured: Measured }).measured.longest = 0;
        });
        await doing(page, "back to all of them", async () => {
          await app.press("Back").click();
          await expect(app.entry("Pizza 996")).toBeInViewport();
        });
        ways.push((await result(page)).longest);
      }
      // What else runs on the machine only makes it slower.
      expect(Math.min(...ways), ways.join(" ")).toBeLessThan(LONGEST_TASK_MS);
    });
  }
});

test("opening an entry asks for nothing", async ({ app, page }) => {
  await app.open(demo());
  await app.entry("Souvenirs").waitFor();
  await app.loadedAhead();
  const asked: string[] = [];
  page.on("request", (request) => {
    // The browser looks at its icon again with every new address.
    if (!request.url().includes("/icon.svg")) asked.push(request.url());
  });

  await app.openEntry("Souvenirs");
  expect(asked).toEqual([]);
});

for (const [size, viewport] of [
  ["phone", PHONE],
  ["desktop", DESKTOP],
] as const) {
  for (const [name, path] of Object.entries({
    landing: "./",
    home: "groups/?demo=1",
    group: demo(),
    editor: demo({ new: true }),
    insights: demo({ view: "insights" }),
    activity: "activity/?demo=1",
    "a wrong invite": "join/",
    "asking for access": "login/?mode=signup",
  })) {
    test(`nothing jumps while ${name} loads on a ${size}`, async ({
      app,
      page,
    }) => {
      await page.setViewportSize(viewport);
      await playAccess(page, { GET: ROOM });
      await app.open(path);
      // eslint-disable-next-line playwright/no-networkidle -- What comes late is what makes a page jump.
      await page.waitForLoadState("networkidle");
      await complete(page);
      await measure(page);
      const { shift } = await result(page);
      expect(shift).toBeLessThanOrEqual(LARGEST_SHIFT);
    });
  }
}
