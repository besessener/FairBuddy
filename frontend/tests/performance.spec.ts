import type { Page } from "@playwright/test";

import { largeBackup } from "./support/backup";
import { demo } from "./support/demo";
import { complete, DESKTOP, expect, PHONE, test, TRIAL } from "./support/test";

const ENTRIES = 1000;
/** `UI.md` section 15. */
const SLOWEST_ANSWER_MS = 200;
const LARGEST_SHIFT = 0.02;
/** A cheap phone is about that much slower than the machine that runs the tests. */
const SLOWER = 4;

interface Measured {
  doing: string;
  slow: string[];
  shift: number;
}

/** Waits until the app has fetched ahead what somebody may open next. */
async function fetchedAhead(page: Page): Promise<void> {
  const count = () =>
    page.evaluate(() => performance.getEntriesByType("resource").length);
  let before = -1;
  await expect
    .poll(
      async () => {
        const isQuiet = before === (await count());
        before = await count();
        return isQuiet;
      },
      { intervals: [2500], timeout: 20_000 },
    )
    .toBe(true);
}

/** Starts to measure how long the page takes to answer, and how far things jump on their own. */
const measure = (page: Page) =>
  page.evaluate(async (limit) => {
    const measured: Measured = { doing: "", slow: [], shift: 0 };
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
    });
  }
});

test("opening an entry asks for nothing", async ({ app, page }) => {
  await app.open(demo());
  await app.entry("Souvenirs").waitFor();
  await fetchedAhead(page);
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
  })) {
    test(`nothing jumps while ${name} loads on a ${size}`, async ({
      app,
      page,
    }) => {
      await page.setViewportSize(viewport);
      await app.open(path);
      await page.waitForLoadState("networkidle");
      await complete(page);
      await measure(page);
      const { shift } = await result(page);
      expect(shift).toBeLessThanOrEqual(LARGEST_SHIFT);
    });
  }
}
