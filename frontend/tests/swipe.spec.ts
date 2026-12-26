import type { Locator, Page } from "@playwright/test";

import type { App } from "./support/app";
import { demo } from "./support/demo";
import { joinGroup, newGroup, newPerson } from "./support/people";
import { DESKTOP, expect, PHONE, settled, test } from "./support/test";

test.use({ viewport: PHONE, hasTouch: true });

const NAME = "Weekend in Lisbon";
const rowOf = (page: Page) =>
  page.getByRole("main").getByRole("link", { name: new RegExp(`^${NAME}`) });
const isChromium = (page: Page) =>
  page.context().browser()!.browserType().name() === "chromium";

/** A finger on a row. In Chromium a real one, so that the browser also decides whether it scrolls. */
async function touch(row: Locator) {
  const page = row.page();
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
  await expect(app.message).toContainText(`${NAME} deleted`);
  await expect(app.dialog).toBeHidden();
  await expect(row).toBeHidden();
  await expect(page).toHaveURL(/\/groups\/$/);
  await app.press("Undo", app.message).click();
  await expect(row).toBeVisible();
});

test("a symbol on green or red is behind the row", async ({ app, page }) => {
  const row = await openGroups(app);
  const behind = page.locator("li > [aria-hidden]").filter({ visible: true });
  const edge = async () => (await row.boundingBox())!.x;
  await expect(behind).toHaveCount(0);

  const right = await push(row, 90);
  await expect(behind).toHaveCSS("background-color", "rgb(0, 119, 74)");
  await expect.poll(edge).toBeCloseTo(80, 0);
  // Not far enough: nothing happens, and the row is no longer aside.
  await right.release();
  await expect.poll(edge).toBeCloseTo(0, 0);
  await expect(behind).toHaveCount(0);

  const left = await push(row, -90);
  await expect(behind).toHaveCSS("background-color", "rgb(200, 16, 46)");
  await left.release();
  await expect(behind).toHaveCount(0);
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
  const symbol = page.locator("li > [aria-hidden] > span");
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

test("scrolling moves no row", async ({ app, page }) => {
  const row = await openGroups(app);
  await swipe(row, 60, -200);
  await expect(page.locator("li > [aria-hidden]")).toHaveCount(0);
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
  await expect(host.message).toContainText("Cabin deleted");
  await expect(row).toBeHidden();
});
