import { inputOf } from "../app/features/entry/entry";
import type { App } from "./support/app";
import { demo, groupPath, money } from "./support/demo";
import { signInWithPassword } from "./support/passkeys";
import {
  joinGroup,
  newExpense,
  newGroup,
  newPerson,
  PASSWORD,
  type Person,
} from "./support/people";
import {
  endpointOf,
  Phone,
  pretendPush,
  pushes,
  theSwitch,
  turnOn,
} from "./support/push";
import {
  DESKTOP,
  type Device,
  expect,
  PHONE,
  test,
  UNANSWERED,
} from "./support/test";

/** Two people in a group in which both have looked around. */
async function cabin(): Promise<{ ada: Person; ben: Person; id: string }> {
  const [ada, ben] = await Promise.all([newPerson("Ada"), newPerson("Ben")]);
  const { id } = await newGroup(ada, "Cabin");
  await joinGroup(ben, ada, id);
  await ada.api.updateGroupLink(id, { seen: 2 });
  return { ada, ben, id };
}

const NEXT_PASSWORD = `${PASSWORD} 2`;
async function changePassword(app: App): Promise<void> {
  await app.press("Change: Password").click();
  await app.dialog.getByLabel("Current password").fill(PASSWORD);
  await app.dialog.getByLabel("New password").fill(NEXT_PASSWORD);
  await app.press("Change password", app.dialog).click();
}

/** Only for one device: other tests may cause some, too. */
const sentTo = async (endpoint: string | null) =>
  (await pushes()).filter((push) => push.endpoint === endpoint);

test.describe("with the worker", () => {
  // They empty the same list on the server.
  test.describe.configure({ mode: "serial" });
  test.use({ worker: true });

  test("an expense of somebody else arrives, and a tap leads there without losing a draft", async ({
    device,
  }) => {
    const { ada, ben, id } = await cabin();
    const app = await device({ storageState: ada.signedIn, viewport: PHONE });
    const { page } = app;
    await pretendPush(page);
    await turnOn(app);
    await page.reload();
    await expect(theSwitch(app)).toBeChecked();
    const phone = await Phone.of(app);

    await newExpense(ada, id, 1000, "Mine");
    const dinner = await newExpense(ben, id, 4800, "Dinner");
    const [push, ...others] = await sentTo(await endpointOf(page));
    expect(others).toEqual([]);
    const shown = await phone.deliver(page, push!.payload);
    expect(shown.title).toBe("Cabin");
    expect(shown.options).toMatchObject({
      body: `Ben added Dinner, ${money(4800)}\nFor you: −${money(2400)}`,
      lang: "en",
      tag: dinner.id,
    });
    const { icon, badge } = shown.options;
    // The last one is for Android.
    for (const picture of [icon, badge, icon?.replace(/[^/]+$/, "clear.png")]) {
      const { ok, headers } = await fetch(picture!);
      expect([ok, headers.get("content-type")]).toEqual([true, "image/png"]);
    }

    await app.open(groupPath({ g: id }));
    await app.newExpense.click();
    await app.typeAmount("12");
    await app.title.fill("Ferry");
    await page.evaluate(() => Object.assign(window, { isSame: true }));
    expect(await phone.tap(shown)).toBeUndefined();
    await expect(app.details("Dinner")).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`g=${id}&e=${dinner.id}`));
    expect(await page.evaluate(() => "isSame" in window)).toBe(true);
    await page.goBack();
    await app.press("Continue").click();
    await expect(app.title).toHaveValue("Ferry");

    // A page that does not listen is left alone.
    await page.goto("privacy/");
    expect(await phone.tap(shown)).toBe(push!.payload.notification.navigate);
    // The message names the main address of the site. Whoever uses another one is signed in only there.
    const { data } = shown.options;
    shown.options.data = data.replace(new URL(data).origin, "https://a.test");
    expect(await phone.tap(shown)).toBe(data);
  });

  for (const [name, viewport] of [
    ["phone", PHONE],
    ["desktop", DESKTOP],
  ] as const) {
    /** The group is open, and was read a moment ago. */
    const inGroup = async (device: Device) => {
      const { ada, ben, id } = await cabin();
      await newExpense(ada, id, 1000, "Mine");
      const app = await device({ storageState: ada.signedIn, viewport });
      const { page } = app;
      await pretendPush(page);
      await turnOn(app);
      await page.reload();
      const phone = await Phone.of(app);
      const endpoint = await endpointOf(page);
      await app.open(groupPath({ g: id }));
      await expect(app.entry("Mine")).toBeVisible();
      const tapNext = async () => {
        const [push] = await sentTo(endpoint);
        await phone.tap(await phone.deliver(page, push!.payload));
      };
      return { app, ben, id, tapNext };
    };

    test(`a tap on a ${name} shows what has just been added or changed`, async ({
      device,
    }) => {
      const { app, ben, id, tapNext } = await inGroup(device);
      const dinner = await newExpense(ben, id, 4800, "Dinner");
      await tapNext();
      await expect(app.details("Dinner")).toContainText(money(4800));

      const [payer] = Object.keys(dinner.payers);
      await ben.api.updateEntry(id, dinner.id, {
        ...inputOf(dinner),
        version: dinner.version,
        amount: 6000,
        baseAmount: 6000,
        payers: { [payer!]: 6000 },
      });
      await tapNext();
      await expect(app.details("Dinner")).toContainText(money(6000));

      // Of what is gone the message leads to the activity, also when that is open.
      await app.open(groupPath({ g: id, view: "activity" }));
      const { page } = app;
      await expect(page.getByText("Ben changed Dinner").first()).toBeVisible();
      await ben.api.deleteEntry(id, dinner.id, dinner.version + 1);
      await tapNext();
      await expect(page.getByText("Ben deleted Dinner").first()).toBeVisible();
    });

    test(`what the list on a ${name} does not have yet is not called deleted`, async ({
      device,
    }) => {
      const { app, ben, id } = await inGroup(device);
      const dinner = await newExpense(ben, id, 4800, "Dinner");
      // No tap, so nobody has told the page to read the group again.
      await app.page.evaluate(
        (search) => history.pushState({}, "", search),
        `?g=${id}&e=${dinner.id}`,
      );
      await expect(app.details("Dinner")).toContainText(money(4800));
    });

    // They change the address when they close.
    test(`a tap on a ${name} leads there from a dialog with an address`, async ({
      device,
    }) => {
      const { app, ben, id, tapNext } = await inGroup(device);
      const paths = ["groups/?create=1"];
      // On a phone that is a page.
      if (!app.isPhone) paths.push(groupPath({ g: id, settle: true }));
      for (const path of paths) {
        await app.open(path);
        await expect(app.dialog).toBeVisible();
        const taxi = await newExpense(ben, id, 700, `Taxi ${path.length}`);
        await tapNext();
        await expect(app.details(taxi.title)).toBeVisible();
        await expect(app.page).toHaveURL(new RegExp(`g=${id}&e=${taxi.id}`));
        await expect(app.dialog).toBeHidden();
      }
    });
  }

  test("the messages follow the language, and stop with mute and with signing out", async ({
    device,
  }) => {
    const { ada, ben, id } = await cabin();
    const app = await device({ storageState: ada.signedIn, viewport: DESKTOP });
    const { page } = app;
    await pretendPush(page);
    await turnOn(app);
    const endpoint = await endpointOf(page);

    const saved = page.waitForResponse(/\/me\/push$/);
    await app.choose("Deutsch");
    await saved;
    await newExpense(ben, id, 4800, "Abendessen");
    const [push] = await sentTo(endpoint);
    expect(push!.payload.notification.body).toMatch(/^Ben hat Abendessen/);
    await app.choose("English");

    await app.open(groupPath({ g: id, view: "settings" }));
    // Not the one that says what has been seen.
    const muted = page.waitForResponse((response) =>
      Boolean(response.request().postData()?.includes('"muted":true')),
    );
    const mute = page.getByRole("switch", { name: "Mute" });
    await mute.click();
    await expect(mute).toBeChecked();
    await muted;
    await newExpense(ben, id, 100, "Quiet");
    expect(await sentTo(endpoint)).toEqual([]);
    await page.reload();
    await expect(mute).toBeChecked();

    await app.go("Settings");
    await app.press("Sign out").click();
    const gone = page.waitForEvent("load");
    await app.press("Sign out", app.dialog).click();
    await gone;
    await expect(page).toHaveURL(/FairBuddy\/$/);
    expect(await endpointOf(page)).toBeNull();
    const kept = await page.evaluate(() => Object.keys(localStorage));
    expect(kept.join()).not.toContain("fairbuddy.cloud");
  });

  test("signing out waits for no answer, and the next start ends what is left", async ({
    device,
  }) => {
    const ada = await newPerson("Ada");
    const app = await device({ storageState: ada.signedIn, viewport: PHONE });
    const { page } = app;
    await pretendPush(page);
    await turnOn(app);
    const endpoint = await endpointOf(page);

    // The server never answers.
    await page.route(/\/me\/push$/, () => undefined);
    const asked = page.waitForRequest(/\/me\/push$/);
    await app.choose("Deutsch");
    await asked;
    await app.press("Abmelden").click();
    // Well before the call gives up.
    const gone = page.waitForEvent("load", { timeout: 5000 });
    await app.press("Abmelden", app.dialog).click();
    await gone;
    const left = () =>
      page.evaluate(async () => ({
        mark: localStorage.getItem("fairbuddy.cloud:push"),
        data: (await indexedDB.databases()).map(({ name }) => name),
      }));
    expect(await left()).toEqual({ mark: null, data: [] });
    expect(await endpointOf(page)).toBeNull();

    // As if the browser had been closed before it was done.
    await page.evaluate(
      (endpoint) =>
        localStorage.setItem(
          "test.push",
          JSON.stringify({ permission: "granted", endpoint, key: "" }),
        ),
      endpoint,
    );
    await page.goto("groups/");
    await expect.poll(() => endpointOf(page)).toBeNull();
  });

  test("signing out everywhere ends the messages on a lost phone, a new password only renews them here", async ({
    device,
  }) => {
    const { ada, ben, id } = await cabin();
    const lost = await device({ storageState: ada.signedIn, viewport: PHONE });
    await pretendPush(lost.page);
    await turnOn(lost);
    const first = await endpointOf(lost.page);

    const saved = lost.page.waitForResponse(/\/me\/push$/);
    await changePassword(lost);
    await saved;
    await expect.poll(() => endpointOf(lost.page)).not.toBe(first);
    await expect(theSwitch(lost)).toBeChecked();
    const second = await endpointOf(lost.page);
    await newExpense(ben, id, 4800, "Dinner");
    const sent = (await pushes()).map(({ endpoint }) => endpoint);
    expect(sent).toContain(second);
    expect(sent).not.toContain(first);

    const other = await device({ viewport: PHONE });
    await other.open("login/");
    await signInWithPassword(other, ada.email, NEXT_PASSWORD);
    await other.page.waitForURL(/groups/);
    await other.go("Settings");
    await other.press("Sign out everywhere").click();
    await other.press("Sign out", other.dialog).click();
    await other.page.waitForURL(/FairBuddy\/$/);
    await newExpense(ben, id, 4800, "Taxi");
    expect(await sentTo(second)).toEqual([]);
  });
});

test.describe("in the settings", () => {
  test.use({ viewport: PHONE });

  test("the switch goes on and off, and says when it did not work", async ({
    device,
    watch,
  }) => {
    watch.allow(/status of 500/, UNANSWERED);
    const { signedIn } = await newPerson("Ada");
    const app = await device({ storageState: signedIn, viewport: PHONE });
    const { page } = app;
    await pretendPush(page);
    await page.route(/\/me\/push$/, (route) => route.fulfill({ status: 500 }));
    await app.open("settings/");
    await theSwitch(app).click();
    await expect(app.message).toContainText("did not work");
    await expect(theSwitch(app)).not.toBeChecked();
    expect(await endpointOf(page)).toBeNull();

    await page.unroute(/\/me\/push$/);
    await theSwitch(app).click();
    await expect(theSwitch(app)).toBeChecked();
    // Turning off needs nobody else.
    await page.context().setOffline(true);
    await theSwitch(app).click();
    await expect(theSwitch(app)).not.toBeChecked();
    expect(await endpointOf(page)).toBeNull();
    await theSwitch(app).click();
    await expect(app.message).toContainText("Needs a connection");
    await expect(theSwitch(app)).not.toBeChecked();
  });

  for (const [answer, says] of [
    ["denied", "Blocked in this browser"],
    ["default", null],
  ] as const) {
    test(`the answer to the browser is ${answer}`, async ({ device }) => {
      const { signedIn } = await newPerson("Ada");
      const app = await device({ storageState: signedIn, viewport: PHONE });
      const { page } = app;
      await pretendPush(page, "default", answer);
      await app.open("settings/");
      await theSwitch(app).click();
      if (says) {
        await expect(page.getByText(says)).toBeVisible();
        await expect(theSwitch(app)).toBeHidden();
        await expect(
          page.getByRole("heading", { name: "Notifications" }),
        ).toBeFocused();
      } else {
        await expect
          .poll(() => page.evaluate(() => Notification.permission))
          .toBe(answer);
        await expect(theSwitch(app)).not.toBeChecked();
      }
      await expect(app.message).toBeHidden();
    });
  }

  test("there is nothing about it without an account", async ({
    app,
    page,
  }) => {
    await pretendPush(page);
    await app.open("settings/?demo=1");
    await expect(page.getByRole("region", { name: "Look" })).toBeVisible();
    await expect(theSwitch(app)).toHaveCount(0);
    await app.open(demo({ view: "settings" }));
    await expect(page.getByRole("switch", { name: "Archive" })).toBeVisible();
    await expect(page.getByRole("switch", { name: "Mute" })).toHaveCount(0);
  });
});

test.describe("the offer on the activity page", () => {
  const offer = ({ page }: App) =>
    page.getByRole("region", { name: "Notifications" });

  async function visit(device: Device, answer?: NotificationPermission) {
    const { ada, ben, id } = await cabin();
    const app = await device({ storageState: ada.signedIn, viewport: PHONE });
    await pretendPush(app.page, "default", answer);
    return { app, ben, id };
  }
  const backAgain = async (app: App) => {
    await app.go("Groups");
    await app.go("Activity");
    await expect(app.page.getByText("Ben joined")).toBeVisible();
  };

  test("turns them on", async ({ device }) => {
    const { app } = await visit(device);
    await app.open("activity/");
    await offer(app).getByRole("button", { name: "Turn on" }).click();
    await expect(offer(app)).toBeHidden();
    await expect(app.heading).toBeFocused();
    expect(await endpointOf(app.page)).not.toBeNull();
    await backAgain(app);
    await expect(offer(app)).toBeHidden();
    // Whoever turns them off later has decided, too.
    await app.go("Settings");
    await theSwitch(app).click();
    await expect(theSwitch(app)).not.toBeChecked();
    await backAgain(app);
    await expect(offer(app)).toHaveCount(0);
  });

  test("is made once", async ({ device }) => {
    const { app } = await visit(device);
    await app.open("activity/");
    await offer(app).getByRole("button", { name: "Not now" }).click();
    await expect(app.heading).toBeFocused();
    await backAgain(app);
    await expect(offer(app)).toBeHidden();
    await app.go("Settings");
    await expect(theSwitch(app)).not.toBeChecked();
  });

  test("stays when the question gets no answer", async ({ device }) => {
    const { app } = await visit(device, "default");
    await app.open("activity/");
    const turnOn = offer(app).getByRole("button", { name: "Turn on" });
    await turnOn.click();
    await expect(turnOn).toBeEnabled();
    await expect(offer(app)).toBeVisible();
  });

  test("waits until somebody else has done something", async ({ device }) => {
    const ada = await newPerson("Ada");
    await newGroup(ada, "Cabin");
    const app = await device({ storageState: ada.signedIn, viewport: PHONE });
    await pretendPush(app.page);
    await app.open("activity/");
    await expect(app.page.getByText("Cabin").first()).toBeVisible();
    await expect(offer(app)).toHaveCount(0);
  });
});
