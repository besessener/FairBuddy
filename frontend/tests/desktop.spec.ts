import type { Page } from "@playwright/test";

import { DEMO_ENTRY, demo, entries, entryCalled, money } from "./support/demo";
import { DESKTOP, expect, PHONE, setPrefs, test, TRIAL } from "./support/test";

test.use({ viewport: DESKTOP });

const LONG_TITLE =
  "Dinner with everybody at the little place behind the harbour";

const overflow = (page: Page) =>
  page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );

test.describe("with the longest names and amounts", () => {
  test.use({ storageState: TRIAL });

  test("nothing is cut at any width", async ({ app, page }) => {
    await app.startGroup({
      name: "Weekend in the mountains near Bregenz with friends",
      me: "Maximiliane-Charlotte",
      people: ["Bartholomew Featherstonehaugh", "Tom"],
    });
    await app.addExpense("12345.67", LONG_TITLE);
    expect(LONG_TITLE).toHaveLength(60);
    await setPrefs(page, { lang: "de" });

    for (const width of [768, 1024, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(
        page.getByRole("link", { name: LONG_TITLE }).first(),
      ).toBeVisible();
      expect(await overflow(page), `${width} pixels`).toBeLessThanOrEqual(0);
      // Money is never broken or cut, whatever else has to give way.
      const cut = await page.evaluate(() =>
        [...document.querySelectorAll("body *")]
          .filter((element) => /\d,\d\d/.test(element.textContent))
          .filter((element) => element.children.length === 0)
          .filter((element) => element.checkVisibility())
          // Only for screen readers.
          .filter(({ clientWidth }) => clientWidth > 1)
          .filter(({ scrollWidth, clientWidth }) => scrollWidth > clientWidth)
          .filter((element) => getComputedStyle(element).display !== "inline")
          .map((element) => element.outerHTML),
      );
      expect(cut, `${width} pixels`).toEqual([]);
    }
  });

  test("a large debt in German reads as −12.345,67 €", async ({
    app,
    page,
  }) => {
    await app.startGroup({ name: "Boat", me: "Ada", people: ["Ben"] });
    await app.newExpense.click();
    await app.typeAmount("12345.67");
    await page.getByRole("combobox", { name: "Paid by" }).selectOption("Ben");
    await page.getByRole("checkbox", { name: /^Ben/ }).uncheck();
    await app.save.click();
    await setPrefs(page, { lang: "de" });
    await expect(app.entry(/./).first()).toContainText(/−12\.345,67\s\$/);
  });
});

test("an entry opens beside the list, with the one before and after", async ({
  app,
  page,
}) => {
  await app.open(demo());
  await app.openEntry("Castle tickets");
  await expect(app.entry("Souvenirs")).toBeVisible();
  await app.press("Next entry").click();
  await expect(app.details("Dinner at the harbour")).toBeVisible();
  await app.press("Previous entry").click();
  await expect(app.details("Castle tickets")).toBeVisible();
  await page.goBack();
  await expect(app.entry("Castle tickets")).toBeVisible();
});

test("the lines between groups are as wide as the page", async ({
  app,
  page,
}) => {
  await app.open("groups/?demo=1");
  const row = page.getByRole("main").getByRole("listitem").nth(1);
  await expect(row).toBeVisible();
  const left = (element: Element) => element.getBoundingClientRect().left;
  expect(await row.evaluate(left)).toBe(await app.heading.evaluate(left));
});

test("the line between the columns reaches the bottom, and a short page does not scroll", async ({
  app,
  page,
}) => {
  await app.open("friends/?demo=1");
  const side = page.locator("main .border-l").first();
  await expect(side).toBeVisible();
  const { bottom, below } = await side.evaluate((element) => ({
    bottom: Math.round(element.getBoundingClientRect().bottom),
    below: document.documentElement.scrollHeight - innerHeight,
  }));
  expect({ bottom, below }).toEqual({ bottom: DESKTOP.height, below: 0 });
});

test("several entries are counted, deleted and brought back together", async ({
  app,
  page,
}) => {
  const titles = [
    "Castle tickets",
    "Dinner at the harbour",
    "Boat tour",
    "Tram day tickets",
    "Pastéis de nata",
  ];
  const sum = titles.reduce(
    (all, title) => all + entryCalled(title).baseAmount,
    0,
  );
  await app.open(demo());
  const box = (title: string) =>
    page.getByRole("checkbox", { name: new RegExp(`^Select ${title}`) });
  await box(titles.at(0)!).check();
  // Shift takes everything in between.
  await box(titles.at(-1)!).click({ modifiers: ["Shift"] });
  await expect(
    page
      .getByText(`${titles.length} selected, ${money(sum)}`)
      .filter({ visible: true })
      .first(),
  ).toBeVisible();

  await app.press("Delete").click();
  for (const title of titles) await expect(app.entry(title)).toBeHidden();
  await app.message.getByRole("button", { name: "Undo" }).click();
  for (const title of titles) await expect(app.entry(title)).toBeVisible();
});

test("the list can be sorted by its headings", async ({ app, page }) => {
  await app.open(demo());
  const sort = page.getByRole("columnheader", { name: "Amount" });
  const amounts = entries.map(({ baseAmount }) => baseAmount);
  for (const [direction, first] of [
    ["descending", Math.max(...amounts)],
    ["ascending", Math.min(...amounts)],
  ] as const) {
    await sort.getByRole("button").click();
    await expect(sort).toHaveAttribute("aria-sort", direction);
    await expect(page.getByRole("table").getByRole("row").nth(1)).toContainText(
      money(first),
    );
  }
});

test("one line is enough for an expense", async ({ app, page }) => {
  await app.open(demo());
  const line = page.getByRole("combobox", {
    name: "Add an expense in one line",
  });
  await line.fill("taxi 18.50 @ben");
  await line.press("Enter");
  await expect(app.entry(/^Taxi$/i)).toContainText(money(1850));
  await expect(app.entry(/^Taxi$/i)).toContainText("Ben");
});

test("a date in the line is the day of the expense", async ({ app, page }) => {
  await app.open(demo());
  const line = page.getByRole("combobox", {
    name: "Add an expense in one line",
  });
  await line.fill("museum 12 yesterday");
  // Seen before it is saved.
  await expect(page.getByRole("option", { name: /Museum/ })).toContainText(
    "Yesterday",
  );
  await line.press("Enter");
  const row = page.getByRole("row", { name: /Museum/ });
  await expect(row).toContainText("Yesterday");
  await expect(row).toContainText(money(1200));
});

test("the keyboard leads from the search into the list", async ({
  app,
  page,
}) => {
  await app.open(demo());
  await app.entry("Souvenirs").waitFor();
  const search = page.getByRole("searchbox", { name: /^Search/ });

  await page.keyboard.press("/");
  await page.keyboard.type("castle");
  await page.keyboard.press("ArrowDown");
  await expect(
    page.getByRole("link", { name: "Castle tickets", exact: true }),
  ).toBeFocused();
  await page.keyboard.press("/");
  await page.keyboard.press("Enter");
  // It is on the screen a moment before it has the focus, and until then Escape still belongs to the search.
  await expect(
    page.getByRole("heading", { name: "Castle tickets" }),
  ).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(app.details("Castle tickets")).toBeHidden();
  await page.keyboard.press("/");
  await page.keyboard.press("Escape");
  await expect(search).toHaveValue("");
  await expect(search).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(search).not.toBeFocused();
});

test("of several pictures one is taken, and that is said", async ({
  app,
  page,
}) => {
  await app.open(demo());
  await app.entry("Souvenirs").waitFor();
  await page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve),
    );
    const dataTransfer = new DataTransfer();
    for (const name of ["a.png", "b.png", "c.png"])
      dataTransfer.items.add(new File([blob!], name, { type: "image/png" }));
    document
      .querySelector("h1")!
      .dispatchEvent(new DragEvent("drop", { bubbles: true, dataTransfer }));
  });
  await expect(app.message).toContainText("2 others were not added");
  await expect(app.press("Enlarge the photo")).toBeInViewport();
  await expect(app.amount).toBeFocused();
});

test("the statement on paper has every entry and no buttons", async ({
  app,
  page,
}) => {
  await app.open(demo());
  await app.entry("Souvenirs").waitFor();
  await page.evaluate(() => dispatchEvent(new Event("beforeprint")));
  await page.emulateMedia({ media: "print" });
  const sheet = page.getByRole("article").filter({ visible: true });
  await expect(sheet).toContainText("Weekend in Lisbon");
  for (const { title } of entries) {
    if (title) await expect(sheet.getByText(title).first()).toBeVisible();
  }
  await expect(page.getByRole("button").filter({ visible: true })).toHaveCount(
    0,
  );
  await page.emulateMedia({ media: null });
  await expect(app.entry("Souvenirs")).toBeVisible();
});

for (const [from, to] of [
  [DESKTOP, PHONE],
  [PHONE, DESKTOP],
] as const) {
  test(`a draft survives when the window goes from ${from.width} to ${to.width} pixels`, async ({
    app,
    page,
  }) => {
    await page.setViewportSize(from);
    await app.open(demo({ new: true }));
    await app.typeAmount("33");
    await app.title.fill("Taxi");
    await page.setViewportSize(to);
    const offer = page.getByRole("button", { name: "Continue" });
    await expect(app.title.or(offer).first()).toBeVisible();
    if (await offer.isVisible()) await offer.click();
    await expect(app.title).toHaveValue("Taxi");
    await expect(app.amount).toHaveValue(/^33/);
  });
}

test("a phone loads nothing of the desktop", async ({ app, page }) => {
  await page.setViewportSize(PHONE);
  const scripts: string[] = [];
  page.on("response", async (response) => {
    if (response.url().endsWith(".js")) scripts.push(await response.text());
  });
  await app.open(demo());
  await app.entry("Souvenirs").waitFor();
  await app.loadedAhead();
  expect(scripts.length).toBeGreaterThan(5);
  expect(scripts.filter((code) => code.includes("ledger-root"))).toEqual([]);
  await expect(page.getByTestId("ledger-root")).toHaveCount(0);
});

test("without the desktop part the phone layout takes over", async ({
  app,
  page,
  watch,
}) => {
  watch.allow(/ERR_FAILED/, /ChunkLoadError/, /Failed to load chunk/);
  await page.route("**/_next/static/chunks/*.js", async (route) => {
    const response = await route.fetch();
    const isDesktop = (await response.text()).includes("ledger-root");
    await (isDesktop ? route.abort() : route.fulfill({ response }));
  });
  await page.goto(demo({ e: DEMO_ENTRY }));
  await expect(
    app.details(entryCalled("Dinner at the harbour").title),
  ).toBeVisible();
  await expect(page.getByTestId("ledger-root")).toHaveCount(0);
  // More files may still be on their way, for later.
  await page.unrouteAll({ behavior: "wait" });
});

test.describe("in the list of groups", () => {
  const NAME = "Weekend in Lisbon";
  const at = (page: Page) =>
    page
      .getByRole("main")
      .getByRole("listitem")
      .filter({
        has: page.getByRole("link", { name: new RegExp(`^${NAME}`) }),
      });

  test.beforeEach(async ({ app, page }) => {
    await app.open(demo());
    await page
      .getByRole("navigation")
      .getByRole("link", { name: "Groups" })
      .click();
  });

  test("a row can be archived and brought back", async ({ app, page }) => {
    const row = at(page);
    const button = app.press(`Archive ${NAME}`, row);
    const link = row.getByRole("link");
    const before = await link.boundingBox();
    // Out of the way until the mouse is there, and nothing moves then.
    await expect(button.locator("..")).toHaveCSS("opacity", "0");
    await row.hover();
    await expect(button.locator("..")).toHaveCSS("opacity", "1");
    expect(await link.boundingBox()).toEqual(before);

    await button.click();
    await expect(app.message).toContainText(`“${NAME}” is in the archive.`);
    await expect(page).toHaveURL(/\/groups\/$/);
    await expect(row).toBeHidden();
    await app.press("Undo", app.message).click();
    await expect(row).toBeVisible();

    await row.hover();
    await button.click();
    await page.getByText("Archived (1)").click();
    await row.hover();
    await app.press(`Take ${NAME} out of the archive`, row).click();
    await expect(app.message).toContainText("is back among your groups.");
    await expect(page.getByText("Archived (1)")).toBeHidden();
  });

  test("a row is deleted with the keyboard, but only after a question", async ({
    app,
    page,
  }) => {
    const row = at(page);
    const button = app.press(`Delete ${NAME}`, row);
    // It comes a moment after the row.
    await expect(button).toBeAttached();
    await row.getByRole("link").focus();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await expect(button).toBeFocused();
    await expect(button.locator("..")).toHaveCSS("opacity", "1");
    await page.keyboard.press("Enter");
    await expect(app.dialog).toContainText(`Delete ${NAME}?`);
    await app.press("Cancel", app.dialog).click();
    await expect(app.dialog).toBeHidden();
    await expect(button).toBeFocused();

    await page.keyboard.press("Enter");
    await app.press("Delete group", app.dialog).click();
    await expect(app.message).toContainText(`“${NAME}” deleted`);
    await expect(app.dialog).toBeHidden();
    await expect(row).toBeHidden();
    await app.press("Undo", app.message).click();
    await expect(row).toBeVisible();
  });
});

test.describe("in the settings", () => {
  test.use({ storageState: TRIAL });

  test("the list beside the settings has their headings, in the language of now", async ({
    app,
    page,
  }) => {
    await app.open("settings/");
    const list = page.getByRole("navigation", { name: /Sections|Abschnitte/ });
    const headings = () =>
      page.getByRole("main").locator("section[id] > h2").allTextContents();
    await expect(list.getByRole("link").first()).toHaveText("Profile");
    await expect(list.getByRole("link")).toHaveText(await headings());
    await app.choose("Deutsch");
    await expect(list.getByRole("link").first()).toHaveText("Profil");
    await expect(list.getByRole("link")).toHaveText(await headings());
  });
});
