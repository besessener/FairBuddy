import type { Locator, Page } from "@playwright/test";

import type { App } from "./support/app";
import { demo, DEMO_FLAT, entries, groupPath } from "./support/demo";
import {
  joinGroup,
  newExpense,
  newGroup,
  newPayment,
  newPerson,
} from "./support/people";
import { DESKTOP, expect, PHONE, test } from "./support/test";
import { settled } from "./support/settled";

test.use({ viewport: PHONE, hasTouch: true });

const NAME = "Weekend in Lisbon";
const rowOf = (page: Page) =>
  page.getByRole("main").getByRole("link", { name: new RegExp(`^${NAME}`) });
const isChromium = (page: Page) =>
  page.context().browser()!.browserType().name() === "chromium";

/** A finger on a row. In Chromium a real one, so that the browser also decides whether it scrolls. */
async function touch(row: Locator) {
  const page = row.page();
  await row.scrollIntoViewIfNeeded();
  const box = (await row.boundingBox())!;
  const start = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  if (isChromium(page)) {
    const tools = await page.context().newCDPSession(page);
    const send = (type: "touchStart" | "touchMove" | "touchEnd", at?: object) =>
      tools.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: at ? [at as { x: number; y: number }] : [],
      });
    await send("touchStart", start);
    return {
      move: (x: number, y = 0) =>
        send("touchMove", { x: start.x + x, y: start.y + y }),
      release: () => send("touchEnd"),
    };
  }
  let at = start;
  const send = (type: string) =>
    row.dispatchEvent(type, {
      pointerId: 7,
      pointerType: "touch",
      isPrimary: true,
      clientX: at.x,
      clientY: at.y,
    });
  await send("pointerdown");
  return {
    move: (x: number, y = 0) => {
      at = { x: start.x + x, y: start.y + y };
      return send("pointermove");
    },
    release: () => send("pointerup"),
  };
}

/** Pushes the row so far. */
async function push(row: Locator, by: number, down = 0) {
  const finger = await touch(row);
  for (let step = 1; step <= 5; step += 1) {
    await finger.move((by * step) / 5, (down * step) / 5);
  }
  return finger;
}
async function swipe(row: Locator, by: number, down = 0): Promise<void> {
  await (await push(row, by, down)).release();
}

/** What comes to light there. */
const behind = (row: Locator) =>
  row.locator("xpath=preceding-sibling::*[@aria-hidden]");

/** The example in the list of groups. */
async function openGroups(app: App): Promise<Locator> {
  await app.open(demo());
  await app.press("Back").click();
  await expect(app.heading).toHaveText("Your groups");
  const row = rowOf(app.page);
  await expect(row).toBeVisible();
  return row;
}

test("to the right a group goes into the archive, and out of it again", async ({
  app,
  page,
}) => {
  const row = await openGroups(app);
  await swipe(row, 200);
  await expect(app.message).toContainText(`“${NAME}” is in the archive.`);
  await expect(row).toBeHidden();
  await app.press("Undo", app.message).click();
  await expect(row).toBeVisible();

  await swipe(row, 200);
  await page.getByText("Archived (1)").click();
  await expect(row).toBeVisible();
  await swipe(row, 200);
  await expect(app.message).toContainText("is back among your groups.");
  await expect(page.getByText("Archived (1)")).toBeHidden();
  await expect(row).toBeVisible();
});

test("to the left a group is deleted, but only after a question", async ({
  app,
  page,
}) => {
  const row = await openGroups(app);
  await swipe(row, -200);
  await expect(app.dialog).toContainText(`Delete ${NAME}?`);
  await app.press("Cancel", app.dialog).click();
  await expect(app.dialog).toBeHidden();
  await expect(row).toBeVisible();

  await swipe(row, -200);
  await app.press("Delete group", app.dialog).click();
  await expect(app.message).toContainText(`“${NAME}” deleted`);
  await expect(app.dialog).toBeHidden();
  await expect(row).toBeHidden();
  await expect(page).toHaveURL(/\/groups\/$/);
  await app.press("Undo", app.message).click();
  await expect(row).toBeVisible();
});

test("a symbol on green or red is behind the row", async ({ app, page }) => {
  const row = await openGroups(app);
  const edge = async () => (await row.boundingBox())!.x;
  await expect(behind(row)).toHaveCount(0);

  const right = await push(row, 90);
  await expect(behind(row)).toHaveCSS("background-color", "rgb(0, 119, 74)");
  await expect.poll(edge).toBeCloseTo(80, 0);
  // Not far enough: nothing happens, and the row is no longer aside.
  await right.release();
  await expect.poll(edge).toBeCloseTo(0, 0);
  await expect(behind(row)).toHaveCount(0);

  const left = await push(row, -90);
  await expect(behind(row)).toHaveCSS("background-color", "rgb(200, 16, 46)");
  await left.release();
  await expect(behind(row)).toHaveCount(0);
  await settled(page);
  await expect(app.dialog).toBeHidden();

  // The page itself never moves sideways, and a tap still opens the group.
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(PHONE.width);
  // eslint-disable-next-line playwright/no-wait-for-timeout -- Chromium takes a tap right after a swipe for stopping the movement, and makes no click of it.
  await page.waitForTimeout(400);
  await row.tap();
  await expect(app.heading).toHaveText(NAME);
});

test("the phone vibrates once and the symbol grows where letting go does it", async ({
  app,
  page,
}) => {
  await page.addInitScript(() => {
    const felt: unknown[] = [];
    Object.assign(window, { felt });
    navigator.vibrate = (pattern) => felt.push(pattern) > 0;
  });
  const felt = () =>
    page.evaluate(() => (window as unknown as { felt: unknown[] }).felt);
  const row = await openGroups(app);
  const symbol = behind(row).locator("span");
  const before = await felt();

  const finger = await push(row, -120);
  await expect(symbol).toHaveCSS("scale", "1");
  expect(await felt()).toEqual(before);
  await finger.move(-180);
  await finger.move(-200);
  await expect(symbol).toHaveCSS("scale", "1.3");
  expect(await felt()).toEqual([...before, 8]);
  // Back again: the finger can still change its mind.
  await finger.move(-60);
  await expect(symbol).toHaveCSS("scale", "1");
  await finger.release();
  await expect(symbol).toHaveCount(0);
  await expect(app.dialog).toBeHidden();
  await expect(row).toBeVisible();
});

test("scrolling moves no row", async ({ app }) => {
  const row = await openGroups(app);
  await swipe(row, 60, -200);
  await expect(behind(row)).toHaveCount(0);
  await expect(app.message).toBeHidden();
  await expect(app.heading).toHaveText("Your groups");
  await expect(row).toBeVisible();
});

test("whoever does not own the group can leave it", async ({
  browserName,
  device,
}) => {
  test.skip(browserName !== "chromium", "One browser is enough for the server");
  const ada = await newPerson("Ada");
  const ben = await newPerson("Ben");
  const { id } = await newGroup(ada, "Cabin");
  await joinGroup(ben, ada, id);

  const guest = await device({
    storageState: ben.signedIn,
    viewport: PHONE,
    hasTouch: true,
  });
  await guest.open("groups/");
  const row = guest.page
    .getByRole("main")
    .getByRole("link", { name: /^Cabin/ });
  await swipe(row, -200);
  await expect(guest.dialog).toContainText("Leave Cabin?");
  await guest.press("Leave group", guest.dialog).click();
  await expect(guest.message).toContainText("You left Cabin.");
  await expect(row).toBeHidden();
  await expect(guest.dialog).toBeHidden();
  expect((await ada.api.getGroup(id))!.group.members).toHaveLength(1);
});

test("on a desktop a button takes the place of the finger", async ({
  browserName,
  device,
}) => {
  test.skip(browserName !== "chromium", "One browser is enough for the server");
  const ada = await newPerson("Ada");
  const ben = await newPerson("Ben");
  const { id } = await newGroup(ada, "Cabin");
  await joinGroup(ben, ada, id);

  const guest = await device({
    storageState: ben.signedIn,
    viewport: DESKTOP,
    hasTouch: true,
  });
  await guest.open("groups/");
  await guest.press("Leave Cabin").click();
  await guest.press("Leave group", guest.dialog).click();
  await expect(guest.message).toContainText("You left Cabin.");
  await expect(guest.press("Leave Cabin")).toBeHidden();
  expect((await ada.api.getGroup(id))!.group.members).toHaveLength(1);
});

test("on a desktop the focus is not lost with the row", async ({ app }) => {
  await app.page.setViewportSize(DESKTOP);
  await app.open("groups/?demo=1");
  for (const button of ["Archive", "Delete"]) {
    const row = app.press(new RegExp(`^${button} `)).first();
    await row.focus();
    await app.page.keyboard.press("Enter");
    if (button === "Delete")
      await app.press("Delete group", app.dialog).click();
    await expect(app.message).toContainText(
      button === "Delete" ? "deleted" : "archive",
    );
    await expect(app.page.locator("main h1")).toBeFocused();
  }
});

test("a group that has changed meanwhile can still be deleted", async ({
  browserName,
  device,
}) => {
  test.skip(browserName !== "chromium", "One browser is enough for the server");
  const ada = await newPerson("Ada");
  const { id } = await newGroup(ada, "Cabin");
  const host = await device({
    storageState: ada.signedIn,
    viewport: PHONE,
    hasTouch: true,
  });
  await host.open("groups/");
  const row = host.page.getByRole("main").getByRole("link", { name: /^Cabin/ });
  await expect(row).toContainText("1 person");
  await joinGroup(await newPerson("Ben"), ada, id);

  await swipe(row, -200);
  await host.press("Delete group", host.dialog).click();
  await expect(host.message).toContainText("“Cabin” deleted");
  await expect(row).toBeHidden();
});

test.describe("an expense", () => {
  const TITLE = entries.find(({ kind }) => kind === "expense")!.title;
  const linkOf = (app: App, title = TITLE) =>
    app.entry(title).getByRole("link").first();

  test("goes to the left, and comes back with Undo", async ({ app }) => {
    await app.open(demo());
    const row = linkOf(app);
    const place = await row.getAttribute("href");
    await swipe(row, -200);
    await expect(app.message).toContainText(`“${TITLE}” deleted`);
    await expect(row).toBeHidden();
    await expect(app.dialog).toBeHidden();
    await expect(app.heading).toHaveText(NAME);
    await app.press("Undo", app.message).click();
    await expect(row).toHaveAttribute("href", place!);
  });

  test("that came back stays, also after the search was open", async ({
    app,
    page,
  }) => {
    await app.open(demo());
    const row = linkOf(app);
    await swipe(row, -200);
    await app.press("Undo", app.message).click();
    await expect(row).toBeVisible();
    // The list sleeps behind the search, and wakes up again.
    await app.press("Search").click();
    await expect(page.getByRole("searchbox")).toBeVisible();
    await page.goBack();
    await expect(page.getByRole("searchbox")).toBeHidden();
    await settled(page);
    await expect(row).toBeVisible();
    await expect(app.message).toBeHidden();
  });

  test("can be changed with a push to the right", async ({ app }) => {
    await app.open(demo());
    const row = linkOf(app);
    await swipe(row, 200);
    await expect(app.title).toHaveValue(TITLE);
    await app.title.fill("Something else");
    await app.save.click();
    await expect(linkOf(app, "Something else")).toBeVisible();
    // One step back leads out of the group, not into the editor again.
    await expect(app.heading).toHaveText(NAME);
    await app.press("Back").click();
    await expect(app.heading).toHaveText("Your groups");
  });

  test("is back in the list when its editor is closed, and opens as before", async ({
    app,
    page,
  }) => {
    await app.open(demo());
    const row = linkOf(app);
    await swipe(row, 200);
    await expect(app.title).toHaveValue(TITLE);
    await app.press("Back").click();
    await expect(app.heading).toHaveText(NAME);
    await expect(behind(row)).toHaveCount(0);
    await expect(row).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(app.details(TITLE)).toBeVisible();
  });

  test("goes at once, without waiting for more code", async ({ app, page }) => {
    await app.open(demo());
    // From here on nothing else arrives.
    await page.route(/\.js$/, () => {});
    const row = linkOf(app);
    await swipe(row, -200);
    await expect(app.message).toContainText(`“${TITLE}” deleted`);
    await expect(row).toBeHidden();
  });

  test("has a pencil or a bin behind it, and stays when not pushed far", async ({
    app,
    page,
  }) => {
    await app.open(demo());
    const row = linkOf(app);
    const edge = async () => (await row.boundingBox())!.x;
    const right = await push(row, 90);
    await expect(behind(row)).toHaveCSS("background-color", "rgb(10, 10, 11)");
    await expect.poll(edge).toBeCloseTo(80, 0);
    await right.release();
    await expect(behind(row)).toHaveCount(0);
    const left = await push(row, -90);
    await expect(behind(row)).toHaveCSS("background-color", "rgb(200, 16, 46)");
    // The page itself never moves sideways.
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(PHONE.width);
    await left.release();
    await expect(behind(row)).toHaveCount(0);
    await expect.poll(edge).toBeCloseTo(0, 0);
    await expect(row).toBeVisible();
    await expect(app.message).toBeHidden();
  });

  test("cannot be changed if it is a payment, only deleted", async ({
    app,
    page,
  }) => {
    await app.open(demo());
    const row = page
      .getByRole("main")
      .getByRole("listitem")
      .getByRole("link", { name: /Payment/ })
      .first();
    await swipe(row, 200);
    await expect(behind(row)).toHaveCount(0);
    await expect(app.heading).toHaveText(NAME);
    await swipe(row, -200);
    await expect(app.message).toContainText("deleted");
  });

  test("stays without a connection, and the page says why", async ({
    browserName,
    device,
  }) => {
    test.skip(
      browserName !== "chromium",
      "One browser is enough for the server",
    );
    const ada = await newPerson("Ada");
    const { id } = await newGroup(ada, "Cabin", ["Ben"]);
    const host = await device({
      storageState: ada.signedIn,
      viewport: PHONE,
      hasTouch: true,
    });
    await host.open(groupPath({ g: id, new: true }));
    await host.typeAmount("12");
    await host.title.fill("Bread");
    await host.save.click();
    const row = linkOf(host, "Bread");
    await expect(row).toBeVisible();
    await host.loadedAhead();
    await host.page.context().setOffline(true);
    await expect(host.status).toContainText("You're offline.");
    for (const by of [200, -200]) {
      await swipe(row, by);
      await expect(host.message).toContainText("Needs a connection");
      await expect(row).toBeVisible();
      // The next one has to say it again.
      await host.press("Close message").click();
      await expect(host.message).toBeHidden();
    }
    expect((await ada.api.listEntries(id, {})).items).toHaveLength(1);
  });

  test("takes no other row along, however long the list is", async ({
    browserName,
    device,
  }) => {
    test.skip(
      browserName !== "chromium",
      "One browser is enough for the server",
    );
    const ROWS = 40;
    const ada = await newPerson("Ada");
    const { id, members } = await newGroup(ada, "Cabin", ["Ben"]);
    const benId = members.find(({ name }) => name === "Ben")!.id;
    await newPayment(ada, id, "Ben", 500);
    for (let n = 1; n < ROWS; n++)
      await newExpense(ada, id, n * 100, `Bread ${n}`);
    const host = await device({
      storageState: ada.signedIn,
      viewport: PHONE,
      hasTouch: true,
    });
    const { page } = host;
    await host.open(groupPath({ g: id }));
    await expect(page.locator("[data-entry]")).toHaveCount(ROWS);
    await host.loadedAhead();
    // Every row writes amounts when it renders.
    await page.evaluate(() => {
      const { prototype } = Intl.NumberFormat;
      const real = Object.getOwnPropertyDescriptor(prototype, "format")!;
      const counted = { amounts: 0 };
      Object.assign(window, { counted });
      Object.defineProperty(prototype, "format", {
        ...real,
        get(this: Intl.NumberFormat): unknown {
          counted.amounts += 1;
          return real.get!.call(this);
        },
      });
    });
    const amounts = () =>
      page.evaluate(
        () =>
          (window as unknown as { counted: { amounts: number } }).counted
            .amounts,
      );

    // The server sends what is younger than ten seconds once more, and that is all of them here. So: nothing new.
    await page.route(/[?&]known=/, (route) =>
      route.fulfill({
        status: 204,
        headers: { "access-control-allow-origin": "*" },
      }),
    );
    const saved = page.waitForResponse(
      (response) => response.request().method() === "DELETE",
    );
    await swipe(linkOf(host, `Bread ${ROWS - 1}`), -200);
    await saved;
    await expect(page.locator("[data-entry]")).toHaveCount(ROWS - 1);
    await settled(page);
    // The balance and the total of the month change, too.
    expect(await amounts()).toBeGreaterThan(0);
    expect(await amounts()).toBeLessThan(ROWS);

    // What a row does show of the group still comes in.
    await page.unroute(/[?&]known=/);
    await ada.api.renameMember(id, benId, "Benno");
    await page.evaluate(() => dispatchEvent(new Event("focus")));
    await expect(host.entry("You paid Benno")).toBeVisible();
  });

  test("of a series asks whether the rest goes too", async ({ app }) => {
    await app.open(demo({ g: DEMO_FLAT }));
    const row = linkOf(app, "Rent");
    await swipe(row, -200);
    await expect(app.dialog).toContainText("This expense repeats");
    await expect(row).toBeVisible();
    await app.press("Only this one", app.dialog).click();
    await expect(app.message).toContainText("“Rent” deleted");
    await expect(app.dialog).toBeHidden();
    // Once more: the question comes back for the next one.
    await swipe(row, -200);
    await expect(app.dialog).toContainText("This expense repeats");
  });

  test("can be deleted in the search too, which stays open", async ({
    app,
  }) => {
    await app.open(demo({ q: TITLE }));
    const row = linkOf(app);
    await swipe(row, -200);
    await expect(app.message).toContainText(`“${TITLE}” deleted`);
    await expect(row).toBeHidden();
    await expect(app.page.getByRole("searchbox")).toHaveValue(TITLE);
    await app.press("Undo", app.message).click();
    await swipe(row, 200);
    await expect(app.title).toHaveValue(TITLE);
    await app.page.goBack();
    await expect(app.page.getByRole("searchbox")).toHaveValue(TITLE);
  });
});
