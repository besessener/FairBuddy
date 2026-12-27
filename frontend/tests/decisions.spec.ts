import type { Route } from "@playwright/test";

import { inputOf } from "../app/features/entry/entry";
import { demo, groupPath, money } from "./support/demo";
import { signInWithPassword } from "./support/passkeys";
import {
  joinGroup,
  newExpense,
  newGroup,
  newPerson,
  type Person,
} from "./support/people";
import {
  DESKTOP,
  type Device,
  expect,
  PHONE,
  test,
  TRIAL,
} from "./support/test";

/** The buttons beside the usual way: what they promise about data has to be what happens to it. */

const failure = (route: Route) =>
  route.fulfill({
    status: 500,
    headers: { "access-control-allow-origin": "*" },
  });

/** Ada and Ben share a group with one expense of 40, and Ada is signed in in a browser. */
async function firewood(device: Device, viewport = DESKTOP) {
  const [ada, ben] = await Promise.all([newPerson("Ada"), newPerson("Ben")]);
  const { id } = await newGroup(ada, "Cabin");
  await joinGroup(ben, ada, id);
  const entry = await newExpense(ada, id, 4000, "Firewood");
  const app = await device({ storageState: ada.signedIn, viewport });
  const amounts = async () =>
    (await ada.api.listEntries(id, {})).items.map(({ amount }) => amount);
  /** Somebody makes it 50, and the open page does not know yet. */
  const change = ({ api }: Person) =>
    api.updateEntry(id, entry.id, {
      ...inputOf(entry),
      amount: 5000,
      baseAmount: 5000,
      payers: { [Object.keys(entry.payers)[0]!]: 5000 },
      version: entry.version,
    });
  return { ada, ben, app, id, e: entry.id, amounts, change };
}

test("“Use theirs” drops my change and leaves the other one", async ({
  device,
  watch,
}) => {
  watch.allow(/status of 409/);
  const { app, ben, id, e, amounts, change } = await firewood(device);
  await app.open(groupPath({ g: id, e, edit: true }));
  await change(ben);
  await app.amount.fill("60");
  await app.save.click();
  await app.press("Use theirs", app.dialog).click();
  await expect(app.dialog).toBeHidden();
  await expect(app.entry("Firewood")).toContainText(money(5000));
  await app.page.reload();
  await expect(app.entry("Firewood")).toContainText(money(5000));
  expect(await amounts()).toEqual([5000]);
});

for (const [answer, left] of [
  ["Delete anyway", []],
  ["Keep it", [5000]],
] as const) {
  test(`“${answer}” does so with an entry that was changed meanwhile`, async ({
    device,
    watch,
  }) => {
    watch.allow(/status of 409/);
    const { app, ben, id, e, amounts, change } = await firewood(device);
    await app.open(groupPath({ g: id, e }));
    await expect(app.details("Firewood")).toBeVisible();
    await change(ben);
    await app.menu("More options", "Delete");
    await expect(app.dialog).toContainText("Ben changed this");
    await app.press(answer, app.dialog).click();
    await expect(app.dialog).toBeHidden();
    await expect(app.entry("Firewood")).toHaveCount(left.length);
    await expect.poll(amounts).toEqual(left);
  });
}

test("“Bring back” makes the older version the current one", async ({
  device,
}) => {
  const { app, ada, id, e, amounts, change } = await firewood(device);
  await change(ada);
  await app.open(groupPath({ g: id, e }));
  await expect(app.details("Firewood")).toContainText(money(5000));
  await app.press(/^History/).click();
  await app.press(/^Bring back the version before/).click();
  await expect(app.message).toContainText("The older version is back.");
  await expect.poll(amounts).toEqual([4000]);
});

test("a new invite link ends the old one", async ({ device }) => {
  const { app, ada, id } = await firewood(device);
  const { code } = await ada.api.getInvite(id, false);
  const link = app.dialog.getByText("/join/#");
  await app.open(groupPath({ g: id }));
  await app.press("Invite").click();
  await expect(link).toContainText(code);
  await app.press("Reset link", app.dialog).click();
  await expect(app.dialog).toContainText("Reset the link?");
  await app.press("Reset link", app.dialog).click();
  await expect(app.message).toContainText("The old one no longer works.");
  await expect(link).not.toContainText(code);

  const guest = await newPerson("Kim");
  await expect(guest.api.openInvite(code)).rejects.toMatchObject({
    code: "invite_invalid",
  });
  const next = (await link.innerText()).split("#")[1]!;
  expect(await guest.api.openInvite(next)).toMatchObject({ name: "Cabin" });
});

test("signing out warns about an expense that was not sent", async ({
  device,
}) => {
  const { app, id } = await firewood(device);
  // Nobody ever answers.
  await app.page.route(/\/entries$/, (route) =>
    route.request().method() === "POST" ? undefined : route.fallback(),
  );
  await app.open(groupPath({ g: id }));
  await app.addExpense("30", "Lamp oil");
  await app.go("Settings");
  await app.press("Sign out").click();
  await expect(app.dialog).toContainText("1 change has not been sent yet");
});

test("what could not be saved stays in the editor", async ({
  device,
  watch,
}) => {
  watch.allow(/status of 500/);
  const { app, id } = await firewood(device, PHONE);
  await app.page.route(/\/rules$/, failure);
  await app.open(groupPath({ g: id, new: true }));
  await app.typeAmount("30");
  await app.title.fill("Rent");
  await app.press("Repeat").click();
  await app.choose("Monthly", app.dialog);
  await app.press("Done", app.dialog).click();
  await app.save.click();
  await expect(app.message).toContainText("Not saved.");
  await expect(app.title).toHaveValue("Rent");
});

test("a spot that somebody else took is gone from the list", async ({
  device,
  watch,
}) => {
  watch.allow(/status of 4\d\d/);
  const [ada, ben, kim] = await Promise.all(
    ["Ada", "Ben", "Kim"].map((name) => newPerson(name)),
  );
  const { id, members } = await newGroup(ada!, "Cabin", ["Tom", "Mia"]);
  const { code } = await ada!.api.getInvite(id, false);
  const app = await device({ storageState: ben!.signedIn });
  await app.open(`join/#${code}`);
  await app.choose("Mia");
  const spot = members.find(({ name }) => name === "Mia")!;
  await kim!.api.joinInvite(code, { claim: spot.id });
  await app.press("Join group").click();
  await expect(app.page.getByRole("alert").first()).toContainText(
    "Someone just took this spot.",
  );
  await expect(app.page.getByRole("radio", { name: "Mia" })).toHaveCount(0);
  await app.choose("Tom");
  await app.press("Join group").click();
  await expect(app.heading).toHaveText("Cabin");
});

test("what the bank charged counts, not the rate of the day", async ({
  app,
}) => {
  await app.open(demo({ new: true }));
  await app.typeAmount("50");
  await app.press(/^Currency: /).click();
  await app.dialog.getByRole("searchbox").fill("dollar");
  await app.dialog.getByText("US Dollar").first().click();
  await app.title.fill("Museum shop");
  await app.press(/^Currency: /).click();
  await app.dialog.getByLabel("What your bank charged").fill("44");
  await app.press("Close", app.dialog).click();
  await app.save.click();
  await expect(app.message).toContainText(`You get back ${money(3300)}.`);
});

test.describe("somebody who started without an account", () => {
  test.use({ storageState: TRIAL });

  test("keeps the group on the device when moving it fails", async ({
    app,
    page,
    watch,
  }) => {
    watch.allow(/status of 500/);
    const robin = await newPerson("Robin");
    await app.startGroup({ name: "Oslo", me: "Robin", people: ["Kim"] });
    await page.route(/:4174\/groups$/, failure);
    await app.open("login/");
    await signInWithPassword(app, robin.email);
    const move = app.press("Move", app.dialog);
    await move.click();
    await expect(move).toBeEnabled();
    await expect(app.dialog).toContainText("It stopped halfway.");
    await expect(app.dialog).toContainText("Oslo");
    expect((await robin.api.getHome()).groups).toHaveLength(0);

    await page.unroute(/:4174\/groups$/);
    await move.click();
    await expect(app.message).toContainText("1 group is in your account now.");
    expect((await robin.api.getHome()).groups).toHaveLength(1);
  });
});
