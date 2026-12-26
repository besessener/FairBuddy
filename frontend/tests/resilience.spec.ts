import type { Route } from "@playwright/test";

import type { App } from "./support/app";
import { groupPath, money } from "./support/demo";
import { joinGroup, newGroup, newPerson, type Person } from "./support/people";
import { type Device, expect, stored, test, TRIAL } from "./support/test";

const ENTRIES = /:4174\/.*\/entries$/;

/** Answers requests that would save an entry in this order; after that the service does. */
async function answerWith(
  app: App,
  ...answers: ((route: Route) => Promise<void>)[]
): Promise<void> {
  await app.page.route(ENTRIES, (route) => {
    const answer =
      route.request().method() === "POST" ? answers.shift() : undefined;
    return answer ? answer(route) : route.continue();
  });
}

const refuse =
  (status: number, retryAfter = "0") =>
  (route: Route) =>
    route.fulfill({
      status,
      headers: {
        "access-control-allow-origin": "*",
        "access-control-expose-headers": "retry-after",
        "retry-after": retryAfter,
      },
      json: { error: { code: status === 429 ? "throttled" : "busy" } },
    });

/** The service has done it, but nobody hears about it. */
const loseAnswer = async (route: Route) => {
  await route.fetch();
  await route.abort("connectionreset");
};

async function openGroup(
  device: Device,
  viewport: { width: number; height: number } | null,
): Promise<{ app: App; ada: Person; id: string }> {
  const ada = await newPerson("Ada");
  const { id } = await newGroup(ada, "Cabin", ["Ben"]);
  const app = await device({ storageState: ada.signedIn, viewport });
  await app.open(groupPath({ g: id }));
  return { app, ada, id };
}

for (const [what, answers] of [
  ["a busy service", [refuse(503), refuse(503)]],
  ["too many requests", [refuse(429, "1")]],
  ["a lost answer", [loseAnswer]],
] as const) {
  test(`an expense arrives exactly once in spite of ${what}`, async ({
    device,
    viewport,
    watch,
  }) => {
    watch.allow(
      /status of (503|429)/,
      // A lost answer, in the words of Chromium and Firefox.
      /ERR_CONNECTION_RESET/,
      /CORS request did not succeed/,
    );
    const { app, ada, id } = await openGroup(device, viewport);
    await answerWith(app, ...answers);

    await app.addExpense("30", "Firewood");
    // It is there at once, whatever the connection does.
    await expect(app.entry("Firewood")).toContainText(money(3000));
    await expect
      .poll(async () => (await ada.api.listEntries(id, {})).items.length)
      .toBe(1);
    await expect(app.page.getByText("Waiting to send")).toHaveCount(0);
    await app.page.reload();
    await expect(app.entry("Firewood")).toHaveCount(1);
    const { items } = await ada.api.listEntries(id, {});
    expect(items).toHaveLength(1);
  });
}

test("an expense that the service refuses is shown and can be sent again", async ({
  device,
  viewport,
  watch,
}) => {
  watch.allow(/status of 422/);
  const { app } = await openGroup(device, viewport);
  await answerWith(app, (route) =>
    route.fulfill({
      status: 422,
      headers: { "access-control-allow-origin": "*" },
      json: { error: { code: "invalid", fields: [] } },
    }),
  );
  await app.addExpense("30", "Firewood");
  const failed = app.page.getByRole("region", {
    name: "1 change was not saved",
  });
  await expect(failed).toContainText("New: Firewood");
  await failed.getByRole("button", { name: "Try again" }).click();
  await expect(failed).toBeHidden();
  await expect(app.entry("Firewood")).toBeVisible();
});

test("an expense for a group that I was removed from is not lost without a word", async ({
  device,
  viewport,
  watch,
}) => {
  watch.allow(/status of 404/, /ERR_FAILED/);
  const [ada, ben] = [await newPerson("Ada"), await newPerson("Ben")];
  const { id } = await newGroup(ada, "Cabin");
  await joinGroup(ben, ada, id);
  const app = await device({ storageState: ben.signedIn, viewport });
  await app.open(groupPath({ g: id }));
  await app.page.route(/:4174\//, (route) => route.abort());
  await app.addExpense("30", "Firewood");
  await expect(app.entry("Firewood")).toContainText("Waiting to send");

  const { group } = (await ada.api.getGroup(id))!;
  const spot = group.members.find(({ name }) => name === "Ben")!;
  await ada.api.removeMember(id, spot.id);
  await app.page.unroute(/:4174\//);
  await app.open("groups/");
  const failed = app.page.getByRole("region", {
    name: "1 change was not saved",
  });
  await expect(failed).toContainText("New: Firewood");
  await expect(failed).toContainText("You are not in this group");
  await failed.getByRole("button", { name: "Discard" }).click();
  await expect(failed).toBeHidden();
  await app.page.reload();
  await expect(app.heading).toBeAttached();
  await expect(failed).toBeHidden();
});

test("a double tap saves one entry", async ({ device, viewport }) => {
  const { app, ada, id } = await openGroup(device, viewport);
  await app.newExpense.click();
  await app.typeAmount("30");
  await app.title.fill("Firewood");
  await app.save.dblclick();
  await expect(app.entry("Firewood")).toHaveCount(1);
  await expect
    .poll(async () => (await ada.api.listEntries(id, {})).items.length)
    .toBe(1);
});

test("a slow answer does not change what a new group starts with", async ({
  device,
  viewport,
}) => {
  const ada = await newPerson("Ada");
  const app = await device({ storageState: ada.signedIn, viewport });
  let answer: () => void = () => undefined;
  const asked = new Promise<void>((resolve) => (answer = resolve));
  await app.page.route(/:4174\/home/, async (route) => {
    await asked;
    await route.continue();
  });
  await app.page.goto("groups/?create=1");
  await expect(app.page.getByRole("navigation").first()).toBeVisible();
  answer();
  // The currency of the profile, not the one of the browser, and no question for the name.
  await expect(app.dialog.getByRole("combobox")).toHaveValue("EUR");
  await expect(app.dialog.getByLabel("Your name")).toBeHidden();
});

test("a session that has ended leads to the sign-in page, which says so", async ({
  device,
  viewport,
  watch,
}) => {
  watch.allow(/status of 400/);
  const app = await device({
    storageState: stored({
      "fairbuddy.session": { v: 1, refreshToken: "expired" },
    }),
    viewport,
  });
  await app.open("groups/");
  await expect(app.page).toHaveURL(/login/);
  await expect(app.page.getByRole("main")).toContainText(/sign in again/i);
});

test("a group that I am not in is explained, with a way out", async ({
  device,
  viewport,
  watch,
}) => {
  watch.allow(/status of 404/);
  const ada = await newPerson("Ada");
  const app = await device({ storageState: ada.signedIn, viewport });
  await app.page.goto(groupPath({ g: "01JGDEM0GR0VP000000000ZZZZ" }));
  await expect(app.heading).toHaveText(
    app.isPhone ? /^You are not in this group/ : "This group is not here",
  );
  await app.press("To my groups").click();
  await expect(app.press("Trip")).toBeVisible();
});

test.describe("without an account", () => {
  test.use({ storageState: TRIAL });

  test("a browser that saves nothing says so and still works", async ({
    app,
    page,
  }) => {
    await page.addInitScript(() =>
      Object.defineProperty(window, "indexedDB", { value: undefined }),
    );
    await app.startGroup({ name: "Oslo", me: "Robin", people: ["Kim"] });
    await app.addExpense("30", "Ferry");
    await expect(app.entry("Ferry")).toBeVisible();
    await expect(app.status).toContainText("This browser saves nothing.");
  });
});
