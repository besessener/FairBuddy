import type { App } from "./support/app";
import { groupPath, money } from "./support/demo";
import { newExpense, newGroup, newPerson } from "./support/people";
import { picture, smallPhoto } from "./support/picture";
import { expect, PHONE, test, TRIAL, UNANSWERED } from "./support/test";

test.use({ worker: true, viewport: PHONE, storageState: TRIAL });

/** On the first visit the worker comes after the page and then keeps what the page has loaded. */
async function keptOffline({ page }: App): Promise<void> {
  const isKept = () =>
    page.evaluate(async () => {
      const loaded = performance
        .getEntriesByType("resource")
        .filter(({ name }) => name.includes("/_next/static/"))
        .map(({ name }) => caches.match(name));
      const kept = await Promise.all(loaded);
      return !!navigator.serviceWorker.controller && kept.every(Boolean);
    });
  await expect.poll(isKept, { timeout: 15_000 }).toBe(true);
}

test("what is added without a connection survives a reload and is sent once", async ({
  device,
  watch,
}) => {
  watch.allow(UNANSWERED);
  const ada = await newPerson("Ada");
  const { id } = await newGroup(ada, "Cabin", ["Ben"]);
  await newExpense(ada, id, 9000, "Firewood");
  const app = await device({ storageState: ada.signedIn, viewport: PHONE });
  const { page } = app;
  await app.open(groupPath({ g: id }));
  await expect(app.entry("Firewood")).toBeVisible();
  await keptOffline(app);

  await page.context().setOffline(true);
  await expect(app.status).toContainText("You're offline.");
  await app.addExpense("30", "Lamp oil");
  await expect(app.entry("Lamp oil")).toContainText("Waiting to send");

  await page.reload();
  await expect(app.entry("Lamp oil")).toContainText(money(3000));
  await expect(app.entry("Lamp oil")).toContainText("Waiting to send");
  expect((await ada.api.listEntries(id, {})).items).toHaveLength(1);

  await page.context().setOffline(false);
  await expect(app.entry("Lamp oil")).not.toContainText("Waiting to send");
  await expect(app.status).not.toContainText("You're offline.");
  await expect
    .poll(async () => {
      const { items } = await ada.api.listEntries(id, {});
      return items.map(({ title }) => title).sort();
    })
    .toEqual(["Firewood", "Lamp oil"]);
  await expect(app.entry("Lamp oil")).toHaveCount(1);
});

test("without an account everything works offline, from the first visit on", async ({
  app,
  page,
  watch,
}) => {
  watch.allow(UNANSWERED);
  // From the start page, which must not keep other files than the group asks for after a reload.
  await app.startGroup({ name: "Oslo", me: "Robin", people: ["Kim"] });
  await app.loadedAhead();
  await keptOffline(app);
  await page.context().setOffline(true);

  await app.addExpense("30", "Ferry");
  await expect(app.entry("Ferry")).toBeVisible();
  const group = page.url();
  for (const [path, heading] of [
    ["groups/", "Your groups"],
    ["activity/", "Activity"],
    ["friends/", "Friends"],
    ["settings/", "Settings"],
  ] as const) {
    await app.open(path);
    await expect(app.heading).toHaveText(heading);
  }
  await app.open(group);
  await app.openEntry("Ferry");
  await app.open(`${group}&view=insights`);
  await expect(app.heading).toHaveText("Insights");
  await expect(page.getByText("Too early to tell")).toBeVisible();
  await app.open(group);
  await app
    .press(/Got the money|Settle up/)
    .first()
    .click();
  await expect(app.press("Got the money")).toBeVisible();
});

test("inviting needs a connection and says so", async ({ device, watch }) => {
  watch.allow(UNANSWERED);
  const ada = await newPerson("Ada");
  const { id } = await newGroup(ada, "Cabin");
  const app = await device({ storageState: ada.signedIn, viewport: PHONE });
  await app.open(groupPath({ g: id }));
  await keptOffline(app);
  await app.page.context().setOffline(true);
  await expect(app.status).toContainText("You're offline.");
  await app.press("Invite").click();
  await expect(app.message).toContainText(/needs a connection/i);
  await expect(app.heading).toHaveText("Cabin");
});

test("a photo seen once is there offline, but cannot be changed", async ({
  device,
  watch,
}) => {
  watch.allow(UNANSWERED);
  const ada = await newPerson("Ada");
  const app = await device({ storageState: ada.signedIn, viewport: PHONE });
  await app.open("settings/");
  await app.press(/^Change: Profile/).click();
  await app.givePhoto(picture());
  await app.press("Use photo").click();
  await app.press("Save", app.dialog).click();
  await expect(app.message).toContainText("Profile saved");
  await keptOffline(app);

  await app.press(/^Change: Profile/).click();
  await app.page.context().setOffline(true);
  await expect(app.status).toContainText("You're offline.");
  let isAsked = false;
  app.page.on("filechooser", () => (isAsked = true));
  for (const what of [/^Change photo$/, /^Remove photo$/]) {
    const button = app.dialog.getByLabel(what).or(app.press(what, app.dialog));
    await expect(button).toBeDisabled();
    await button.press("Space");
    await expect(app.message).toContainText(/needs a connection/i);
  }
  expect(isAsked).toBe(false);
  await expect(app.photos(app.dialog)).toHaveCount(1);
  await app.page.reload();
  await expect(app.photos()).toHaveCount(1);
});

test("the photo of a group is loaded once and is there offline", async ({
  device,
  watch,
}) => {
  watch.allow(UNANSWERED);
  const ada = await newPerson("Ada");
  const { id } = await newGroup(ada, "Cabin");
  const app = await device({ storageState: ada.signedIn, viewport: PHONE });
  const { page } = app;
  let loaded = 0;
  page.on("request", (request) => {
    if (request.method() === "GET" && /\/images\//.test(request.url()))
      loaded++;
  });
  await app.open("groups/");
  const row = page.getByRole("link", { name: /^Cabin/ });
  // Or its answer brings the photo already, and the reload cuts that off.
  await expect(row).toBeVisible();
  const jpeg = await smallPhoto(page);
  await ada.api.setGroupImage(id, await ada.api.uploadImage(id, jpeg));
  await page.reload();
  const photo = row.locator("img");
  const isDrawn = () =>
    photo.evaluate((image: HTMLImageElement) => image.naturalWidth);
  await expect.poll(isDrawn).toBe(128);
  expect(loaded).toBe(1);
  await keptOffline(app);

  // Each of these answers signs the photo anew.
  await page.reload();
  await expect.poll(isDrawn).toBe(128);
  await app.loadedAhead();
  expect(loaded).toBe(1);
  await row.click();
  await expect(app.heading).toHaveText("Cabin");
  await app.loadedAhead();

  await page.context().setOffline(true);
  await app.open("groups/");
  await expect(app.status).toContainText("You're offline.");
  await expect.poll(isDrawn).toBe(128);
  expect(loaded).toBe(1);
});

test("the worker takes over a page that has begun without it", async ({
  app,
  page,
}) => {
  await app.open("groups/");
  await keptOffline(app);
  // The same happens to a page that is opened in the few milliseconds in which the worker takes over the others.
  const session = await page.context().newCDPSession(page);
  await Promise.all([
    page.waitForEvent("load"),
    session.send("Page.reload", { ignoreCache: true }),
  ]);
  await expect
    .poll(() =>
      page.evaluate(() => Boolean(navigator.serviceWorker.controller)),
    )
    .toBe(true);
});

test("a script that is on its way when the worker takes over is kept, too", async ({
  device,
}) => {
  const ada = await newPerson("Ada");
  await newGroup(ada, "Cabin");
  const app = await device({ storageState: ada.signedIn, viewport: PHONE });
  const { page } = app;
  const isInCharge = () =>
    page.waitForFunction(() => navigator.serviceWorker.controller);
  const ahead = await (await page.request.get("sw.js")).text();
  let late = "";
  await page.context().route(/_next\/static\/chunks\//, async (route) => {
    const request = route.request();
    const name = request.url().split("/").at(-1)!;
    // Only what the page itself asks for, and the worker does not fetch by itself.
    if (!late && !request.serviceWorker() && !ahead.includes(name)) {
      late = request.url();
      await isInCharge();
    }
    await route.continue();
  });
  await app.open("groups/");
  await isInCharge();
  expect(late).not.toBe("");
  await expect
    .poll(() => page.evaluate(async (url) => !!(await caches.match(url)), late))
    .toBe(true);
});
