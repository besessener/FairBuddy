import type { Locator } from "@playwright/test";

import { inputOf } from "../app/features/entry/entry";
import type { Rule } from "../app/lib/client";
import type { App } from "./support/app";
import { groupPath, money } from "./support/demo";
import { signInWithPassword } from "./support/passkeys";
import {
  CODE,
  joinGroup,
  newEmail,
  newExpense,
  newGroup,
  newPayment,
  newPerson,
  PASSWORD,
} from "./support/people";
import { picture, smallPhoto } from "./support/picture";
import { readQr } from "./support/qr";
import {
  DESKTOP,
  type Device,
  expect,
  PHONE,
  test,
  TRIAL,
  UNANSWERED,
} from "./support/test";

const PAYPAL = "RobinExample";

async function signUp(app: App, email: string, stay = true): Promise<void> {
  const { page } = app;
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page
    .getByRole("checkbox", { name: /^Stay signed in/ })
    .setChecked(stay);
  await app.press("Create account", page.getByRole("main")).click();
  await page.getByLabel("Code from the email").fill(CODE);
}

test("an account can be made, left, and found again with a new password", async ({
  app,
  page,
  watch,
}) => {
  // The browser reports the refused password itself.
  watch.allow(/status of 400/);
  const email = newEmail("ada");
  await app.open("login/?mode=signup");
  await signUp(app, email);
  await expect(page).toHaveURL(/\/groups\//);
  await expect(app.press("Trip")).toBeVisible();
  await page.reload();
  await expect(app.press("Trip")).toBeVisible();

  await app.go("Settings");
  await app.press("Sign out").click();
  await app.press("Sign out", app.dialog).click();
  await expect(page).not.toHaveURL(/settings/);

  await app.open("login/");
  await signInWithPassword(app, email, "not the right password");
  await expect(page.getByRole("alert").first()).toBeVisible();
  await app.press("Forgot password?").click();
  await page.getByLabel("Email").fill(email);
  await app.press("Send code").click();
  await page.getByLabel("Code from the email").fill(CODE);
  await page.getByLabel("New password").fill("another long password 7");
  await app.press("Set new password").click();
  await expect(page).toHaveURL(/\/groups\//);
});

test("a friend scans the invite, makes an account and takes over the spot", async ({
  device,
}) => {
  const ada = await newPerson("Ada");
  const group = await newGroup(ada, "Cabin", ["Ben", "Mia"]);
  await newExpense(ada, group.id, 9000, "Firewood");

  const host = await device({ storageState: ada.signedIn, viewport: DESKTOP });
  await host.open(groupPath({ g: group.id }));
  await host.press("Invite").click();
  const link = await readQr(
    host.dialog.getByRole("img", { name: "Invite to Cabin" }),
  );
  await expect(host.dialog.getByText(link)).toBeVisible();

  const guest = await device({ viewport: PHONE, hasTouch: true });
  await guest.page.goto(link);
  await expect(guest.page.getByText("Ada invites you")).toBeVisible();
  await guest.press("Continue with email").click();
  await signUp(guest, newEmail("ben"));
  await expect(
    guest.page.getByText("Who are you in this group?"),
  ).toBeVisible();
  await guest.choose(/^Ben/);
  await guest.press("Join group").click();
  await expect(guest.heading).toHaveText("Cabin");
  await expect(guest.entry("Firewood")).toContainText(
    `lent to you ${money(3000)}`,
  );

  // What one adds, the other one sees.
  await guest.addExpense("30", "Lamp oil");
  await host.page.reload();
  await expect(host.entry("Lamp oil")).toContainText(
    `lent to you ${money(1000)}`,
  );
});

test("an invite that does not work says so", async ({ app, page, watch }) => {
  watch.allow(/status of 404/);
  await app.open("join/#AAAAAAAAAAAAAAAAAAAAAA");
  await expect(page.getByText("This invite no longer works")).toBeVisible();
});

test("two people change the same entry, and nothing is lost in silence", async ({
  device,
  watch,
}) => {
  watch.allow(/status of 409/);
  const ada = await newPerson("Ada");
  const ben = await newPerson("Ben");
  const group = await newGroup(ada, "Cabin");
  await joinGroup(ben, ada, group.id);
  const { id } = await newExpense(ada, group.id, 4000, "Firewood");
  const edit = groupPath({ g: group.id, e: id, edit: true });
  const [first, second] = await Promise.all([
    device({ storageState: ada.signedIn, viewport: DESKTOP }),
    device({ storageState: ben.signedIn, viewport: PHONE }),
  ]);
  await Promise.all([first.open(edit), second.open(edit)]);

  await second.amount.fill("50");
  await second.save.click();
  await expect(second.message).toContainText("Saved.");

  await first.amount.fill("60");
  await first.save.click();
  await expect(first.dialog).toContainText(
    "Ben changed this while you were editing.",
  );
  await expect(first.dialog).toContainText(money(5000));
  await expect(first.dialog).toContainText(money(6000));
  await first.press("Keep mine", first.dialog).click();
  await expect(first.entry("Firewood")).toContainText(money(6000));

  await second.page.reload();
  await expect(second.page.getByText(money(6000)).first()).toBeVisible();
});

for (const [reason, name] of [
  ["nobody_left", "Ben"],
  ["payer_left", "You"],
] as const) {
  test(`a repeating expense that stopped goes on with ${name} (${reason})`, async ({
    device,
  }) => {
    const ada = await newPerson("Ada");
    const { id, me, members } = await newGroup(ada, "Flat", ["Ben", "Mia"]);
    const [ben, mia] = ["Ben", "Mia"].map(
      (known) => members.find((member) => member.name === known)!.id,
    );
    const payer = reason === "nobody_left" ? ben! : mia!;
    const app = await device({ storageState: ada.signedIn, viewport: PHONE });
    // It takes a month until the server stops one.
    const rule: Rule = {
      id: "01JGRENT000000000000000001",
      version: 1,
      every: "month",
      start: "2026-01-01",
      end: null,
      next: null,
      status: "paused",
      reason,
      template: {
        title: "Rent",
        note: "",
        category: "home",
        amount: 9000,
        payers: { [payer]: 9000 },
        split: { mode: "equal", members: [me, ben!] },
      },
    };
    await app.page.route(`**/groups/${id}/rules`, (route) =>
      route.fulfill({ json: { items: [rule] } }),
    );
    if (payer === mia) await ada.api.removeMember(id, mia!);
    await app.open(groupPath({ g: id, view: "recurring" }));
    await app.press("Choose who pays").click();
    await expect(
      app.dialog.getByLabel("Paid by").locator("option:checked"),
    ).toHaveText(name);
  });
}

test("Undo says when a friend could not be taken out of the group again", async ({
  device,
  watch,
}) => {
  watch.allow(UNANSWERED);
  const ada = await newPerson("Ada");
  const ben = await newPerson("Ben");
  await joinGroup(ben, ada, (await newGroup(ada, "Cabin")).id);
  await newGroup(ada, "Flat");
  const app = await device({ storageState: ada.signedIn, viewport: PHONE });
  await app.open("friends/");
  await app.page.getByRole("main").getByRole("link", { name: /^Ben/ }).click();
  await app.press("Add to a group").click();
  await app.dialog.getByRole("button", { name: "Flat" }).click();
  await expect(app.message).toContainText("Ben is now in Flat.");
  await app.page.route(/\/members\//, (route) => route.abort());
  await app.press("Undo").click();
  await expect(app.message).toContainText("That didn't work");
});

test("a conflict that was closed does not hide the next one", async ({
  device,
  watch,
}) => {
  watch.allow(/status of 409/);
  const ada = await newPerson("Ada");
  const ben = await newPerson("Ben");
  const { id } = await newGroup(ada, "Cabin");
  await joinGroup(ben, ada, id);
  const app = await device({ storageState: ada.signedIn, viewport: DESKTOP });
  const [pizza, taxi] = [
    await newExpense(ada, id, 4000, "Pizza"),
    await newExpense(ada, id, 4000, "Taxi"),
  ];
  await app.open(groupPath({ g: id }));
  for (const entry of [pizza, taxi]) {
    await app.entry(entry.title).getByRole("link").first().click();
    await app.press("Edit").click();
    await app.amount.fill("60");
    await ben.api.updateEntry(id, entry.id, {
      ...inputOf(entry),
      version: entry.version,
      note: "For two",
    });
    await app.save.click();
    await expect(app.dialog).toContainText(entry.title);
    await expect(app.dialog).toContainText(
      "Ben changed this while you were editing.",
    );
    await app.page.keyboard.press("Escape");
    await expect(app.dialog).toBeHidden();
  }
});

test("a message on a tablet does not lie on the button to save", async ({
  device,
}) => {
  const ada = await newPerson("Ada");
  const { id } = await newGroup(ada, "Cabin");
  const { id: e } = await newExpense(ada, id, 4000, "Firewood");
  const app = await device({
    storageState: ada.signedIn,
    viewport: { width: 820, height: 1000 },
  });
  await app.open(groupPath({ g: id, e, edit: true }));
  await app.amount.fill("60");
  await app.loadedAhead();
  await app.page.context().setOffline(true);
  await app.save.click();
  await expect(app.message).toContainText("Needs a connection");
  const [message, save] = [
    (await app.message.boundingBox())!,
    (await app.save.boundingBox())!,
  ];
  expect(message.y + message.height).toBeLessThanOrEqual(save.y);
});

test("payment details reach only those who owe, with the exact amount in the link", async ({
  device,
}) => {
  const robin = await newPerson("Robin");
  const kim = await newPerson("Kim");
  const group = await newGroup(robin, "Cabin");
  await joinGroup(kim, robin, group.id);
  await newExpense(robin, group.id, 2501, "Firewood");

  const payee = await device({ storageState: robin.signedIn, viewport: PHONE });
  await payee.open("settings/");
  await payee.press("Add: PayPal").click();
  await payee.dialog.getByRole("textbox", { name: /^PayPal/ }).fill(PAYPAL);
  await payee.press("Save", payee.dialog).click();
  await expect(payee.page.getByText(PAYPAL)).toBeVisible();

  const payer = await device({ storageState: kim.signedIn, viewport: PHONE });
  await payer.open(groupPath({ g: group.id }));
  await payer.press(/Settle up/).click();
  const { balance } = (await kim.api.getGroup(group.id))!.group.members.find(
    ({ name }) => name === "Kim",
  )!;
  await expect(payer.press(`Open PayPal, ${money(-balance)}`)).toHaveAttribute(
    "href",
    `https://paypal.me/${PAYPAL}/${(-balance / 100).toFixed(2)}EUR`,
  );
  // It asks for the part when only a part is paid.
  await payer.amount.fill("4.50");
  await expect(payer.press("Open PayPal, €4.50")).toHaveAttribute(
    "href",
    `https://paypal.me/${PAYPAL}/4.50EUR`,
  );
  await payer.choose("All");
  // For the phone of somebody else; this one opens PayPal.
  await payer.press("Show QR code").click();
  const code = payer.page.getByRole("img", { name: /^PayPal QR code/ });
  expect(await readQr(code)).toBe(
    `https://paypal.me/${PAYPAL}/${(-balance / 100).toFixed(2)}EUR`,
  );
  await payer.press("Mark as paid").click();
  await expect(payer.message).toContainText("Marked as paid");

  await payee.open(groupPath({ g: group.id }));
  await payee.press("Got it").click();
  await expect(payee.message).toContainText(
    `${money(-balance)} from Kim confirmed.`,
  );
});

test("a photo of the receipt is kept with the entry", async ({ device }) => {
  const ada = await newPerson("Ada");
  const group = await newGroup(ada, "Cabin", ["Ben"]);
  const app = await device({ storageState: ada.signedIn, viewport: PHONE });
  await app.open(groupPath({ g: group.id, new: true }));
  const picture = await app.page.screenshot();
  await app.typeAmount("12");
  await app.title.fill("Matches");
  await app.giveFile(app.press("Photo"), {
    name: "receipt.png",
    mimeType: "image/png",
    buffer: picture,
  });
  await app.save.click();
  await app.openEntry("Matches");
  await app.press("Open the photo of Matches").click();
  const photo = app.dialog.getByRole("img", { name: "Photo of Matches" });
  await expect
    .poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(100);
});

/** Opens a group in which somebody else has added a photo. Lists the calls for its address, and those for the photo. */
async function openWithPhoto(device: Device) {
  const [ada, ben] = await Promise.all([newPerson("Ada"), newPerson("Ben")]);
  const { id } = await newGroup(ada, "Cabin");
  await joinGroup(ben, ada, id);
  const matches = await newExpense(ada, id, 1200, "Matches");
  const app = await device({ storageState: ben.signedIn, viewport: PHONE });
  const { page } = app;
  const asked: string[] = [];
  const loaded: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (request.method() !== "GET" || !pathname.includes("/images/")) return;
    (pathname.startsWith("/groups/") ? asked : loaded).push(request.url());
  });
  await app.open("groups/");
  const image = await ada.api.uploadImage(id, await smallPhoto(page));
  await ada.api.setEntryImage(id, matches.id, image);
  await app.goToGroup("Cabin");
  return { app, asked, loaded };
}
const isDrawn = (photo: Locator) =>
  expect
    .poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBe(128);

test("a photo is loaded once, however often somebody looks at it", async ({
  device,
}) => {
  const { app, asked, loaded } = await openWithPhoto(device);
  const small = app
    .details("Matches")
    .getByRole("img", { name: "Photo of Matches" });
  const large = app.dialog.getByRole("img", { name: "Photo of Matches" });
  const lookAtIt = async () => {
    await app.openEntry("Matches");
    await isDrawn(small);
    await app.press("Open the photo of Matches").click();
    await isDrawn(large);
    await app.page.goBack();
    await expect(app.dialog).toBeHidden();
    await app.page.goBack();
    await expect(app.details("Matches")).toBeHidden();
  };
  await lookAtIt();
  await lookAtIt();
  expect([asked.length, loaded.length]).toEqual([1, 1]);
});

test("a photo that could not be loaded gets another address", async ({
  device,
  watch,
}) => {
  watch.allow(UNANSWERED);
  const { app, asked } = await openWithPhoto(device);
  const { page } = app;
  await page.route(
    ({ pathname }) => pathname.startsWith("/images/"),
    (route) => route.abort(),
    { times: 1 },
  );
  await app.openEntry("Matches");
  const entry = app.details("Matches");
  await expect(entry).toContainText("The photo could not be loaded.");
  await app.press("Try again", entry).click();
  // The tap also opens it large.
  await isDrawn(app.dialog.getByRole("img", { name: "Photo of Matches" }));
  expect(asked.length).toBeGreaterThan(1);
});

test("others see my photo until I remove it", async ({ device }) => {
  const ada = await newPerson("Ada");
  const ben = await newPerson("Ben");
  const group = await newGroup(ada, "Cabin");
  await joinGroup(ben, ada, group.id);
  await newExpense(ada, group.id, 4000, "Firewood");
  const mine = await device({ storageState: ada.signedIn, viewport: PHONE });
  const other = await device({ storageState: ben.signedIn, viewport: DESKTOP });
  await other.open(groupPath({ g: group.id }));
  await expect(other.entry("Firewood")).toBeVisible();
  await expect(other.photos()).toHaveCount(0);

  await mine.open("settings/");
  await mine.press(/^Change: Profile/).click();
  await mine.givePhoto(picture());
  await mine.press("Use photo").click();
  await mine.press("Save", mine.dialog).click();
  await expect(mine.message).toContainText("Profile saved");
  await expect(mine.photos()).not.toHaveCount(0);

  await other.page.reload();
  await expect(other.photos()).not.toHaveCount(0);

  await mine.press(/^Change: Profile/).click();
  await mine.press("Remove photo", mine.dialog).click();
  await mine.press("Save", mine.dialog).click();
  await expect(mine.photos()).toHaveCount(0);
  await other.page.reload();
  await expect(other.entry("Firewood")).toBeVisible();
  await expect(other.photos()).toHaveCount(0);
});

test("a new name leaves alone what another device does with the photo", async ({
  device,
}) => {
  const ada = await newPerson("Ada");
  const app = await device({ storageState: ada.signedIn, viewport: PHONE });
  await app.open("settings/");
  await app.press(/^Change: Profile/).click();
  // Opened before the photo came, and still open when this device learns of it.
  const image = await ada.api.uploadProfileImage(await smallPhoto(app.page));
  await ada.api.setProfileImage(image);
  await app.page.clock.install({ time: Date.now() + 60_000 });
  await app.page.evaluate(() => dispatchEvent(new Event("focus")));
  await expect(app.photos(app.dialog)).toHaveCount(1);
  await app.dialog.getByLabel("Your name").fill("Ada L.");
  await app.press("Save", app.dialog).click();
  await expect(app.message).toContainText("Profile saved");
  await expect
    .poll(async () => (await ada.api.getHome()).profile)
    .toMatchObject({ name: "Ada L.", imageId: image });
});

test("when the photo cannot be saved, nothing of the profile is", async ({
  device,
  watch,
}) => {
  watch.allow(/500/);
  const ada = await newPerson("Ada");
  const app = await device({ storageState: ada.signedIn, viewport: PHONE });
  await app.open("settings/");
  await app.press(/^Change: Profile/).click();
  await app.dialog.getByLabel("Your name").fill("Eva");
  await app.givePhoto(picture());
  await app.press("Use photo").click();
  await app.page.route("**/me/images", (route) =>
    route.request().method() === "POST"
      ? route.fulfill({
          status: 500,
          headers: { "access-control-allow-origin": "*" },
        })
      : route.fallback(),
  );
  await app.press("Save", app.dialog).click();
  await expect(app.message).toContainText("That didn't work");
  await expect(app.dialog.getByLabel("Your name")).toHaveValue("Eva");
  expect((await ada.api.getHome()).profile?.name).toBe("Ada");

  await app.page.unroute("**/me/images");
  await app.press("Save", app.dialog).click();
  await expect(app.message).toContainText("Profile saved");
  await expect
    .poll(async () => (await ada.api.getHome()).profile)
    .toMatchObject({ name: "Eva", imageId: expect.any(String) });
});

test("a deleted account leaves its name, and the others go on", async ({
  device,
  watch,
}) => {
  watch.allow(/status of 4\d\d/);
  const ada = await newPerson("Ada");
  const ben = await newPerson("Ben");
  const group = await newGroup(ada, "Cabin");
  await joinGroup(ben, ada, group.id);
  await newExpense(ben, group.id, 4000, "Firewood");

  const leaving = await device({ storageState: ben.signedIn, viewport: PHONE });
  await leaving.open("settings/");
  await leaving.press("Delete account").click();
  await leaving.dialog.getByLabel("Current password").fill(PASSWORD);
  await leaving.dialog.getByText("I understand").click();
  await leaving.press("Delete account", leaving.dialog).click();
  await expect(leaving.page).not.toHaveURL(/settings/);
  await leaving.open("login/");
  await signInWithPassword(leaving, ben.email, PASSWORD);
  await expect(leaving.page.getByRole("alert").first()).toBeVisible();
  await expect(leaving.page).toHaveURL(/login/);

  const staying = await device({ storageState: ada.signedIn, viewport: PHONE });
  await staying.open(groupPath({ g: group.id }));
  await expect(staying.entry("Firewood")).toContainText("Ben paid");
  await expect(staying.entry("Firewood")).toContainText(
    `lent to you ${money(2000)}`,
  );
});

test("the way into a group names it, and knows who is there already", async ({
  app,
  page,
}) => {
  const ada = await newPerson("Ada");
  const group = await newGroup(ada, "Cabin", ["Tom"]);
  const { code } = await ada.api.getInvite(group.id, false);
  await app.open(`join/#${code}`);
  await app.press("Continue with email").click();
  const main = page.getByRole("main");
  await expect(main).toContainText("You need an account to join “Cabin”.");
  await expect(app.press("Try it without an account")).toBeHidden();
  await signUp(app, newEmail("tom"));

  await app.choose("I'm new here");
  await page.getByLabel("Your name in this group").fill("tom");
  await app.press("Yes, that's me").click();
  await expect(page.getByRole("radio", { name: "Tom" })).toBeChecked();
  await app.press("Join group").click();
  await expect(app.message).toContainText("You are in “Cabin” now.");
  expect((await ada.api.getGroup(group.id))!.group.members).toHaveLength(2);
});

test("whoever pays reads that the money never arrived", async ({ device }) => {
  const ada = await newPerson("Ada");
  const ben = await newPerson("Ben");
  const { id } = await newGroup(ada, "Cabin");
  await joinGroup(ben, ada, id);
  await newPayment(ben, id, "Ada", 1500);

  const host = await device({ storageState: ada.signedIn, viewport: PHONE });
  await host.open(groupPath({ g: id }));
  await host.press("Not received").click();
  await expect(host.message).toContainText("Ben will see this");

  const payer = await device({ storageState: ben.signedIn, viewport: PHONE });
  await expect(async () => {
    await payer.open("activity/");
    await expect(payer.page.getByRole("main")).toContainText(
      "Ada did not receive your payment",
      { timeout: 2000 },
    );
  }).toPass();
});

test("activity leads to an entry that this device has not loaded yet", async ({
  device,
}) => {
  const ada = await newPerson("Ada");
  const { id } = await newGroup(ada, "Cabin");
  await newExpense(ada, id, 9000, "Firewood");
  const app = await device({ storageState: ada.signedIn, viewport: PHONE });
  await app.open("activity/");
  await app.press("You added Firewood").click();
  await expect(app.details("Firewood")).toBeVisible();
});

test.describe("somebody who started without an account", () => {
  test.use({ storageState: TRIAL });

  test("comes from the invite to an account with the same group", async ({
    app,
    page,
  }) => {
    await app.startGroup({ name: "Oslo", me: "Robin", people: ["Kim"] });
    await app.press("Invite").click();
    await app.press("Create account", app.dialog).click();
    await signUp(app, newEmail("robin"), false);
    await app.press("Move", app.dialog).click();
    await app.goToGroup("Oslo");

    await page.reload();
    await expect(page.getByRole("main")).toContainText(
      "You were signed out by the reload.",
    );
  });

  test("takes the groups and the photo along", async ({
    app,
    device,
    page,
  }) => {
    await app.startGroup({ name: "Oslo", me: "Robin", people: ["Kim"] });
    await app.addExpense("30", "Ferry");
    await app.go("Settings");
    await app.press(/^Change: Profile/).click();
    await app.givePhoto(picture());
    await app.press("Use photo").click();
    await app.press("Save", app.dialog).click();
    await expect(app.photos()).not.toHaveCount(0);
    await app.press("Create account").click();
    const email = newEmail("robin");
    await signUp(app, email);
    await app.press("Move", app.dialog).click();
    await expect(
      page.getByText("1 group is in your account now.").first(),
    ).toBeVisible();

    // It is really in the account: another device has it too.
    const other = await device({ viewport: PHONE });
    await other.open("login/");
    await signInWithPassword(other, email, PASSWORD);
    await other.goToGroup("Oslo");
    await expect(other.entry("Ferry")).toContainText(money(3000, "USD"));
    await other.showBalances();
    await expect(other.photos()).not.toHaveCount(0);
  });
});
