import type { Page } from "@playwright/test";

import { type Cognito, createCognito } from "../app/lib/auth/cognito";
import type { App } from "./support/app";
import {
  Authenticator,
  givePasskey,
  signInWithPasskey,
  signInWithPassword,
  withoutPasskeys,
} from "./support/passkeys";
import {
  API,
  CODE,
  joinGroup,
  newEmail,
  newGroup,
  newPayment,
  newPerson,
  PASSWORD,
  type Person,
} from "./support/people";
import { complete, expect, test } from "./support/test";

const OFFER = "Sign in faster next time";
const main = (app: App) => app.page.getByRole("main");
/** In the dialog, and not the copy for screen readers. */
const noted = (app: App, hasText: string) =>
  app.dialog.getByRole("paragraph").filter({ hasText });
const known = (app: App) =>
  app.page.evaluate(() => localStorage.getItem("fairbuddy.passkey"));

/** Holds back what Cognito says to one operation, or refuses it. */
async function onOperation(
  app: App,
  operation: string,
  act: "refuse" | "wait",
): Promise<() => void> {
  let goOn = (): void => undefined;
  const gate = new Promise<void>((resolve) => (goOn = resolve));
  await app.page.route("**/auth/", async (route) => {
    const target = route.request().headers()["x-amz-target"];
    if (!target?.endsWith(`.${operation}`)) return route.fallback();
    if (act === "wait") {
      await gate;
      return route.fallback();
    }
    return route.fulfill({
      status: 400,
      headers: { "access-control-allow-origin": "*" },
      json: { __type: "TooManyRequestsException" },
    });
  });
  return goOn;
}

/** From here on, until the page is left by a new load. */
const countQuestions = (page: Page) =>
  page.evaluate(() => {
    const real = navigator.credentials.get.bind(navigator.credentials);
    const counted = window as Window & { questions?: number };
    counted.questions = 0;
    navigator.credentials.get = (options) => {
      counted.questions! += 1;
      return real(options);
    };
  });
const questions = (page: Page) =>
  page.evaluate(() => (window as Window & { questions?: number }).questions);

/** On from the start, as on the live site. */
const stay = ({ page }: App) =>
  page.getByRole("checkbox", { name: /^Stay signed in/ });

async function forgetPassword(app: App, email: string): Promise<void> {
  await app.open("login/?mode=forgot");
  await app.page.getByLabel("Email").fill(email);
  await app.press("Send code").click();
}
async function enterNewPassword(app: App): Promise<void> {
  const { page } = app;
  await page.getByLabel("Code from the email").fill(CODE);
  await page.getByLabel("New password").fill(`${PASSWORD} 2`);
  await app.press("Set new password").click();
}
/** "Forgot password?" up to the new one. */
async function resetPassword(app: App, email: string): Promise<void> {
  await forgetPassword(app, email);
  await enterNewPassword(app);
}

async function signOut(app: App): Promise<void> {
  await app.go("Settings");
  await app.press("Sign out").click();
  await app.press("Sign out", app.dialog).click();
  await expect(app.page).not.toHaveURL(/settings/);
}

/** Signed in with a password, in the settings with the list of passkeys open. */
async function openPasskeys(app: App, { email }: Person): Promise<void> {
  await app.open("login/");
  await signInWithPassword(app, email);
  await expect(app.page).toHaveURL(/\/groups\//);
  await app.go("Settings");
  await app.press("Passkeys").click();
}
async function addPasskey(app: App, person: Person): Promise<void> {
  await openPasskeys(app, person);
  await app.press("Add passkey", app.dialog).click();
  await expect(noted(app, "Passkey added.")).toBeVisible();
  await expect(app.dialog.getByText("This device")).toBeVisible();
}

test("a passkey is added, signs in with one tap, and is removed again", async ({
  app,
  page,
}) => {
  const device = await Authenticator.plugInto(page);
  const ada = await newPerson("Ada");
  await newGroup(ada, "Cabin");
  await addPasskey(app, ada);
  expect(await device.stored()).toBe(1);

  // One device needs only one.
  await app.press("Add passkey", app.dialog).click();
  await expect(noted(app, "already has a passkey")).toBeVisible();
  // Nothing lies on the list.
  await expect(app.message).toHaveCount(0);
  await app.press("Close", app.dialog).click();
  await expect(app.press("Passkeys")).toBeFocused();
  await expect(app.press("Passkeys")).toHaveAccessibleDescription("1 passkey");
  await signOut(app);

  await app.open("login/");
  await expect(main(app).getByText(ada.email)).toBeVisible();
  await expect(page.getByLabel("Email")).toHaveCount(0);
  await app.press("Sign in with passkey").click();
  await expect(main(app).getByRole("link", { name: /^Cabin/ })).toBeVisible();
  // Whoever has one is not offered another.
  await expect(page.getByText(OFFER)).toHaveCount(0);

  await app.go("Settings");
  await app.press("Passkeys").click();
  await app.press(/^Remove: /, app.dialog).click();
  await app.press("Cancel", app.dialog).click();
  await expect(app.press(/^Remove: /, app.dialog)).toBeFocused();
  await app.press(/^Remove: /, app.dialog).click();
  await expect(app.dialog).toContainText("Your password stays.");
  await app.press("Remove", app.dialog).click();
  await expect(app.dialog.getByText("No passkeys yet")).toBeVisible();
  await expect(app.dialog).toContainText("signed in stay signed in");
  // The password manager forgets it too, and the page for signing in the address.
  await expect.poll(() => device.stored()).toBe(0);
  expect(await known(app)).toBeNull();
  await app.press("Sign out everywhere", app.dialog).click();
  await expect(app.dialog).toContainText("within 30 minutes");
  await expect(app.dialog).not.toContainText("passkey");
});

test("whoever comes back finds the passkey behind the big button", async ({
  app,
  page,
}) => {
  await Authenticator.plugInto(page);
  const ada = await newPerson("Ada");
  await addPasskey(app, ada);
  await app.press("Close", app.dialog).click();
  await signOut(app);
  await app.press("Continue with email").click();
  await expect(app.heading).toHaveText("Sign in");
  await expect(app.press("Sign in with passkey")).toBeVisible();
  await app.press("Create account").click();
  await expect(app.heading).toHaveText("Create account");
  await expect(page.getByLabel("Email")).toHaveValue("");
  await app.press("Sign in", main(app)).click();
  await app.press("Sign in with passkey").click();
  await expect(page).toHaveURL(/\/groups\//);
});

test("staying signed in works with a passkey too", async ({ app, page }) => {
  await Authenticator.plugInto(page);
  const ada = await newPerson("Ada");
  await newGroup(ada, "Cabin");
  await addPasskey(app, ada);
  await app.press("Close", app.dialog).click();
  await signOut(app);

  await app.open("login/");
  await expect(stay(app)).toBeChecked();
  await app.press("Sign in with passkey").click();
  await expect(main(app).getByRole("link", { name: /^Cabin/ })).toBeVisible();
  await page.reload();
  await expect(main(app).getByRole("link", { name: /^Cabin/ })).toBeVisible();
});

test("whoever changes their mind loses nothing", async ({ app, page }) => {
  const device = await Authenticator.plugInto(page);
  const ada = await newPerson("Ada");
  await device.recognises(false);
  await openPasskeys(app, ada);
  const add = app.press("Add passkey", app.dialog);
  await add.click();
  await expect(add).not.toHaveAttribute("aria-busy");
  await expect(app.dialog.getByRole("alert")).toHaveText(["", ""]);
  await expect(app.dialog.getByText("No passkeys yet")).toBeVisible();
  await device.recognises(true);
  await add.click();
  await expect(app.dialog.getByText("This device")).toBeVisible();
  await app.press("Close", app.dialog).click();
  await signOut(app);

  await app.open("login/");
  await device.recognises(false);
  const enter = app.press("Sign in with passkey");
  await enter.click();
  await expect(enter).not.toHaveAttribute("aria-busy");
  await expect(main(app).getByRole("alert")).toHaveText("");
  await expect(main(app).getByRole("status")).toContainText("Not signed in.");

  // The password is one tap away.
  await app.press("Use password").click();
  await expect(page.getByLabel("Email")).toHaveValue(ada.email);
  await expect(page.getByLabel("Password", { exact: true })).toBeFocused();
  await page.reload();
  await app.press("Another account").click();
  await expect(page.getByLabel("Email")).toBeFocused();
  await expect(page.getByLabel("Email")).toHaveValue("");
  await page.reload();
  await expect(page.getByLabel("Email")).toBeVisible();
});

test("nobody comes in with a passkey they have left", async ({ app, page }) => {
  await Authenticator.plugInto(page);
  const [ada, ben] = await Promise.all([newPerson("Ada"), newPerson("Ben")]);
  await newGroup(ben, "Harbour");
  await addPasskey(app, ada);
  await app.press("Close", app.dialog).click();
  await signOut(app);

  await app.open("login/");
  const answer = await onOperation(app, "InitiateAuth", "wait");
  await app.press("Sign in with passkey").click();
  await app.press("Another account").click();
  await expect(page.getByLabel("Email")).toBeFocused();
  answer();
  await complete(page);
  await expect(page).toHaveURL(/login/);
  expect(await known(app)).toBeNull();
  await signInWithPassword(app, ben.email);
  await expect(main(app).getByRole("link", { name: /^Harbour/ })).toBeVisible();
});

test("the password wins over a passkey that takes long", async ({
  app,
  page,
}) => {
  const device = await Authenticator.plugInto(page);
  const ada = await newPerson("Ada");
  await addPasskey(app, ada);
  await app.press("Close", app.dialog).click();
  await signOut(app);
  await device.answers(false);
  await app.open("login/");
  await app.press("Sign in with passkey").click();
  await app.press("Use password").click();
  // The first question has ended, or the browser would refuse this one.
  await app.press("Sign in with passkey").click();
  await complete(page);
  await expect(main(app).getByRole("alert")).toHaveText("");
  await signInWithPassword(app, ada.email);
  await expect(page).toHaveURL(/\/groups\//);
});

test("a second question takes the place of the first", async ({
  app,
  page,
}) => {
  const device = await Authenticator.plugInto(page);
  await device.answers(false);
  const ada = await newPerson("Ada");
  await openPasskeys(app, ada);
  const ask = () => app.press("Add passkey", app.dialog).click();
  const isAsking = app.dialog.locator("[aria-busy]");
  for (let count = 0; count < 2; count += 1) {
    await ask();
    await complete(page);
    await expect(isAsking).toBeVisible();
    await expect(app.dialog.getByRole("alert")).toHaveText(["", ""]);
    await app.press("Close", app.dialog).click();
    await app.press("Passkeys").click();
  }
  await device.answers(true);
  await ask();
  await expect(noted(app, "Passkey added.")).toBeVisible();
  expect(await device.stored()).toBe(1);
});

test("a passkey that was removed elsewhere leads to the password", async ({
  app,
  page,
}) => {
  await Authenticator.plugInto(page);
  const ada = await newPerson("Ada");
  await addPasskey(app, ada);
  await app.press("Close", app.dialog).click();
  await signOut(app);
  const [passkey] = await ada.cognito.listPasskeys(ada.accessToken);
  await ada.cognito.removePasskey(ada.accessToken, passkey!.id);
  await app.open("login/");
  await app.press("Sign in with passkey").click();
  await expect(main(app)).toContainText("No passkey for this address");
  await expect(page.getByLabel("Email")).toHaveValue(ada.email);
  await expect(page.getByLabel("Password", { exact: true })).toBeFocused();
  await signInWithPassword(app, ada.email);
  await expect(page).toHaveURL(/\/groups\//);
});

test("a borrowed device needs the password for a new passkey", async ({
  app,
  page,
  watch,
}) => {
  watch.allow(/status of 400/);
  const device = await Authenticator.plugInto(page);
  const ada = await newPerson("Ada");
  await openPasskeys(app, ada);
  await page.clock.setSystemTime(Date.now() + 15 * 60_000);
  await app.press("Add passkey", app.dialog).click();
  const password = app.dialog.getByLabel("Password", { exact: true });
  await expect(password).toBeFocused();
  const go = app.press("Add passkey", app.dialog);
  await go.click();
  await expect(app.dialog).toContainText("Enter your password.");
  await password.fill("not the right password");
  await go.click();
  await expect(app.dialog.getByRole("alert").first()).toContainText(
    "Your current password is not right.",
  );
  expect(await device.stored()).toBe(0);
  await password.fill(PASSWORD);
  await go.click();
  await expect(noted(app, "Passkey added.")).toBeVisible();
  expect(await device.stored()).toBe(1);
});

/** What a new browser is like: the device still has the passkey, the site knows nothing. */
async function forgetHere(app: App): Promise<void> {
  await app.page.evaluate(() => localStorage.clear());
  await app.open("login/");
}

test("in a new browser the passkey says whose it is, so nobody types an email", async ({
  app,
  page,
}) => {
  await Authenticator.plugInto(page);
  const ada = await newPerson("Ada");
  await newGroup(ada, "Cabin");
  await addPasskey(app, ada);
  await app.press("Close", app.dialog).click();
  await signOut(app);
  await forgetHere(app);

  await expect(page.getByLabel("Email")).toHaveValue("");
  await app.press("Sign in with passkey").click();
  await expect(main(app).getByRole("link", { name: /^Cabin/ })).toBeVisible();
  // From now on this browser knows, and one question is enough.
  expect(await known(app)).toContain(ada.email);
  await expect(page.getByText(OFFER)).toBeHidden();
  await signOut(app);
  await app.open("login/");
  await expect(main(app)).toContainText(ada.email);
});

test("whoever says no to the second question needs only one more", async ({
  app,
  page,
}) => {
  const device = await Authenticator.plugInto(page);
  const ada = await newPerson("Ada");
  await addPasskey(app, ada);
  await app.press("Close", app.dialog).click();
  await signOut(app);
  await forgetHere(app);

  const answer = await onOperation(app, "InitiateAuth", "wait");
  const asked = page.waitForRequest((request) =>
    Boolean(request.headers()["x-amz-target"]?.endsWith(".InitiateAuth")),
  );
  await app.press("Sign in with passkey").click();
  await asked;
  await device.recognises(false);
  answer();
  await expect(app.message).toContainText("Please confirm once more.");
  await expect(main(app)).toContainText("Not signed in.");
  await expect(main(app).getByRole("alert")).toHaveText("");

  await device.recognises(true);
  await countQuestions(page);
  await app.press("Sign in with passkey").click();
  await expect(page).toHaveURL(/\/groups\//);
  expect(await questions(page)).toBe(1);
});

test("a passkey that the account no longer has opens nothing", async ({
  app,
  page,
}) => {
  await Authenticator.plugInto(page);
  const ada = await newPerson("Ada");
  await addPasskey(app, ada);
  const [passkey] = await ada.cognito.listPasskeys(ada.accessToken);
  await ada.cognito.removePasskey(ada.accessToken, passkey!.id);
  await app.press("Close", app.dialog).click();
  await signOut(app);
  await forgetHere(app);
  await app.press("Sign in with passkey").click();
  await expect(main(app).getByRole("alert").last()).toContainText(
    "That didn't work with the passkey.",
  );
  await expect(page).toHaveURL(/login/);
});

test("an address without a passkey is told so", async ({ app, page }) => {
  await Authenticator.plugInto(page);
  const ada = await newPerson("Ada");
  await app.open("login/");
  const ask = app.press("Sign in with passkey");
  await page.getByLabel("Email").fill("ada");
  await ask.click();
  await expect(page.getByLabel("Email")).toBeFocused();
  await expect(main(app)).toContainText("Enter an email address");
  await expect(main(app)).not.toContainText("Enter your password.");

  await page.getByLabel("Email").fill(ada.email);
  await ask.click();
  await expect(main(app).getByRole("alert").last()).toContainText(
    "No passkey for this address on this device.",
  );
  await signInWithPassword(app, ada.email);
  await expect(page).toHaveURL(/\/groups\//);
});

test("whoever has no passkey any more can still create an account", async ({
  app,
  page,
}) => {
  await Authenticator.plugInto(page);
  const ada = await newPerson("Ada");
  await app.open("login/?mode=signup");
  await app.press("Sign in", main(app)).click();
  await page.getByLabel("Email").fill(ada.email);
  await app.press("Sign in with passkey").click();
  await expect(main(app).getByRole("alert").last()).toContainText(
    "No passkey for this address on this device.",
  );
  await app.press("Create account", main(app)).click();
  await expect(app.heading).toHaveText("Create account");
});

test("a passkey is offered once after a password", async ({ app, page }) => {
  const device = await Authenticator.plugInto(page);
  const ada = await newPerson("Ada");
  await app.open("login/");
  await signInWithPassword(app, ada.email);
  // First the group, then the rest.
  await expect(app.press("Trip")).toBeVisible();
  await expect(page.getByText(OFFER)).toHaveCount(0);
  await app.press("Trip").click();
  await app.createGroup({ name: "Oslo" });
  await app.go("Groups");
  await expect(page.getByText(OFFER)).toBeVisible();
  await app.press("Not now").click();
  await expect(page.getByText(OFFER)).toHaveCount(0);
  await expect(app.heading).toBeFocused();
  await signOut(app);

  await app.open("login/");
  await signInWithPassword(app, ada.email);
  await expect(main(app).getByRole("link", { name: /^Oslo/ })).toBeVisible();
  await expect(page.getByText(OFFER)).toHaveCount(0);
  expect(await device.stored()).toBe(0);
});

test("the offer adds a passkey", async ({ app, page }) => {
  const device = await Authenticator.plugInto(page);
  const ada = await newPerson("Ada");
  await newGroup(ada, "Cabin");
  await app.open("login/");
  await signInWithPassword(app, ada.email);
  await app.press("Add passkey").click();
  await expect(app.message).toContainText("Passkey added.");
  await expect(page.getByText(OFFER)).toHaveCount(0);
  expect(await device.stored()).toBe(1);
  expect(await known(app)).toContain(ada.email);
});

test("a device that is not one's own gets no offer", async ({ app, page }) => {
  await Authenticator.plugInto(page);
  const ada = await newPerson("Ada");
  await newGroup(ada, "Cabin");
  await app.open("login/");
  await stay(app).setChecked(false);
  await signInWithPassword(app, ada.email);
  await expect(main(app).getByRole("link", { name: /^Cabin/ })).toBeVisible();
  await expect(page.getByText(OFFER)).toHaveCount(0);
});

test("a payment to confirm comes before the offer", async ({ app, page }) => {
  await Authenticator.plugInto(page);
  const [ada, ben] = await Promise.all([newPerson("Ada"), newPerson("Ben")]);
  const { id } = await newGroup(ada, "Cabin");
  await joinGroup(ben, ada, id);
  await newPayment(ben, id, "Ada", 500);
  await app.open("login/");
  await signInWithPassword(app, ada.email);
  await expect(main(app).getByText("1 payment to confirm")).toBeVisible();
  await expect(page.getByText(OFFER)).toHaveCount(0);
});

test("a new password tells about the passkeys", async ({ app, page }) => {
  const ada = await newPerson("Ada");
  await givePasskey(ada, "one");
  await givePasskey(ada, "two");
  await resetPassword(app, ada.email);
  await expect(app.dialog).toContainText("You also have 2 passkeys");
  // Somebody with one of them is faster.
  const thief = await ada.cognito.signIn(ada.email, `${PASSWORD} 2`);
  await app.press("Show passkeys", app.dialog).click();
  await app
    .press(/^Remove: /, app.dialog)
    .first()
    .click();
  await app.press("Remove", app.dialog).click();
  await expect(app.press(/^Remove: /, app.dialog)).toBeVisible();
  await expect(app.dialog).toContainText("Your other devices are signed out");
  await expect(ada.cognito.refresh(thief.refreshToken)).rejects.toMatchObject({
    code: "sessionEnded",
  });
  await app.press("Close", app.dialog).click();
  await expect(page).toHaveURL(/\/groups\//);

  await app.go("Settings");
  await app.press("Change: Password").click();
  await app.dialog.getByLabel("Current password").fill(`${PASSWORD} 2`);
  await app.dialog.getByLabel("New password").fill(`${PASSWORD} 3`);
  await app.press("Change password", app.dialog).click();
  await expect(app.dialog).toContainText("You also have 1 passkey.");
  await app.press("Continue", app.dialog).click();
  await expect(app.dialog).toBeHidden();
  await expect(app.press("Change: Password")).toBeFocused();
});

/** Vic asks for a new password, but somebody else has signed up with the address and never confirmed it. */
async function takeBack(app: App) {
  const vic = newEmail("Vic");
  const cognito = createCognito(`${API}/auth`, "tests");
  await cognito.signUp(vic, PASSWORD);
  await forgetPassword(app, vic);
  await app.page.getByLabel("Code from the email").fill(CODE);
  await expect(app.heading).toHaveText("Set a new password");
  return { vic, cognito };
}

/** Somebody signs in with a passkey after the new password, just before the site counts them. */
async function expectThiefToBeOut(
  app: App,
  meanwhile: (cognito: Cognito, accessToken: string) => Promise<unknown>,
) {
  const { page } = app;
  const { vic, cognito } = await takeBack(app);
  // From the first code to the new password their own password works.
  const { accessToken } = await cognito.signIn(vic, PASSWORD);
  await givePasskey({ cognito, accessToken }, "stranger");
  const counted = page.waitForRequest((request) =>
    Boolean(
      request.headers()["x-amz-target"]?.endsWith(".ListWebAuthnCredentials"),
    ),
  );
  const goOn = await onOperation(app, "ListWebAuthnCredentials", "wait");
  await enterNewPassword(app);
  await counted;
  const stranger = await signInWithPasskey(cognito, vic, "stranger");
  await meanwhile(cognito, stranger.accessToken);
  goOn();
  await expect(page).toHaveURL(/\/groups\//);
  await expect(cognito.refresh(stranger.refreshToken)).rejects.toMatchObject({
    code: "sessionEnded",
  });
  const own = await cognito.signIn(vic, `${PASSWORD} 2`);
  expect(await cognito.listPasskeys(own.accessToken)).toEqual([]);
}

test("whoever signed up with the address of somebody else loses it, passkey and all", async ({
  app,
  watch,
}) => {
  // This is how Cognito says that nobody has confirmed the address.
  watch.allow(/status of 400/);
  await expectThiefToBeOut(app, async () => undefined);
});

test("and also when they take the passkey away before it is counted", async ({
  app,
  watch,
}) => {
  watch.allow(/status of 400/);
  await expectThiefToBeOut(app, (cognito, accessToken) =>
    cognito.removePasskey(accessToken, "stranger"),
  );
});

test("the next one to sign in keeps their passkeys", async ({
  app,
  page,
  watch,
}) => {
  watch.allow(/status of 400/);
  const ben = await newPerson("Ben");
  await givePasskey(ben, "own");
  await takeBack(app);
  await onOperation(app, "GlobalSignOut", "refuse");
  await enterNewPassword(app);
  await expect(app.dialog).toContainText("Other devices may still");
  // Somebody signs out in another tab.
  const other = await page.context().newPage();
  await other.goto(page.url());
  await other.evaluate(() =>
    new BroadcastChannel("fairbuddy.auth").postMessage({ type: "signed-out" }),
  );
  await expect(app.dialog).toBeHidden();
  await page.unrouteAll();
  await app.press("Sign in").first().click();
  await page.getByLabel("Email").fill(ben.email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await app.press("Sign in", page.getByRole("main")).click();
  await expect(page).toHaveURL(/\/groups\//);
  expect(await ben.cognito.listPasskeys(ben.accessToken)).toHaveLength(1);
});

test("a new password says when other devices may still be signed in", async ({
  app,
  page,
  watch,
}) => {
  watch.allow(/status of 400/);
  const ada = await newPerson("Ada");
  const isTold = () =>
    expect(app.dialog).toContainText(
      "Other devices may still be signed in. “Sign out everywhere” in Settings ends that.",
    );
  await onOperation(app, "GlobalSignOut", "refuse");
  await resetPassword(app, ada.email);
  await isTold();
  await expect(app.dialog).not.toContainText("passkey");
  await app.press("Continue", app.dialog).click();
  await expect(page).toHaveURL(/\/groups\//);

  await app.go("Settings");
  await app.press("Change: Password").click();
  await app.dialog.getByLabel("Current password").fill(`${PASSWORD} 2`);
  await app.dialog.getByLabel("New password").fill(`${PASSWORD} 3`);
  await app.press("Change password", app.dialog).click();
  await isTold();
  await app.press("Continue", app.dialog).click();
  await expect(app.press("Change: Password")).toBeFocused();
});

test("signing out everywhere tells about the passkeys", async ({
  app,
  page,
}) => {
  const ada = await newPerson("Ada");
  await app.open("login/");
  await signInWithPassword(app, ada.email);
  await app.go("Settings");
  await expect(app.press("Passkeys")).toHaveAccessibleDescription(/^None yet/);
  // Added after this page has counted them.
  await givePasskey(ada, "one");
  await app.press("Sign out everywhere").click();
  await expect(app.dialog).toContainText("You have 1 passkey.");
  await app.press("Show passkeys", app.dialog).click();
  await app.press(/^Remove: /, app.dialog).click();
  await app.press("Remove", app.dialog).click();
  await app.press("Sign out everywhere", app.dialog).click();
  await app.press("Sign out", app.dialog).click();
  await expect(page).not.toHaveURL(/settings/);
});

test("where passkeys do not work they are still told and removed", async ({
  app,
  page,
}) => {
  await withoutPasskeys(page);
  const ada = await newPerson("Ada");
  await givePasskey(ada, "one");
  await resetPassword(app, ada.email);
  await expect(app.dialog).toContainText("You also have 1 passkey.");
  await app.press("Continue", app.dialog).click();
  await expect(page).toHaveURL(/\/groups\//);
  await app.go("Settings");
  await app.press("Passkeys").click();
  await expect(app.dialog).toContainText("Passkeys do not work in this");
  await expect(app.press("Add passkey", app.dialog)).toHaveCount(0);
  await app.press(/^Remove: /, app.dialog).click();
  await app.press("Remove", app.dialog).click();
  await expect(app.dialog.getByText("No passkeys yet")).toBeVisible();
  await app.press("Close", app.dialog).click();
  await expect(app.press("Passkeys")).toHaveCount(0);
});

test("a new password mentions passkeys also when nobody can count them", async ({
  app,
  page,
  watch,
}) => {
  watch.allow(/status of 400/);
  const ada = await newPerson("Ada");
  await onOperation(app, "ListWebAuthnCredentials", "refuse");
  await resetPassword(app, ada.email);
  await expect(app.dialog).toContainText("If you have passkeys");
  await app.press("Continue", app.dialog).click();
  await expect(page).toHaveURL(/\/groups\//);
  await app.go("Settings");
  await expect(app.press("Passkeys")).toHaveAccessibleDescription(
    "Face, finger or device code",
  );
});

test("a changed address needs the password, and is the one that is remembered", async ({
  app,
  page,
  watch,
}) => {
  watch.allow(/status of 400/);
  await Authenticator.plugInto(page);
  const ada = await newPerson("Ada");
  await addPasskey(app, ada);
  await app.press("Close", app.dialog).click();
  await app.press("Change: Email").click();
  const next = `new-${ada.email}`;
  const asked: (string | undefined)[] = [];
  page.on("request", (request) =>
    asked.push(request.headers()["x-amz-target"]?.split(".").at(-1)),
  );
  const password = app.dialog.getByLabel("Current password");
  const send = app.press("Send code", app.dialog);
  await app.dialog.getByLabel("New email").fill(next);
  await send.click();
  await expect(password).toHaveAccessibleDescription(
    "Enter your current password.",
  );
  await password.fill("not the right password");
  await send.click();
  await expect(app.dialog).toContainText("Your current password is not right.");
  expect(asked).toContain("InitiateAuth");
  expect(asked).not.toContain("UpdateUserAttributes");
  expect(await ada.cognito.getEmail(ada.accessToken)).toBe(ada.email);
  await password.fill(PASSWORD);
  await send.click();
  const code = app.dialog.getByLabel("Code from the email");
  await code.fill("123");
  await app.press("Confirm", app.dialog).click();
  await expect(
    app.dialog.getByRole("alert").filter({ hasText: "Enter all 6 digits." }),
  ).toBeVisible();
  await expect(code).toHaveAccessibleDescription("Enter all 6 digits.");
  await code.fill(CODE);
  await expect(app.message).toContainText(next);
  await signOut(app);
  await app.open("login/");
  await app.press("Sign in with passkey").click();
  await expect(page).toHaveURL(/\/groups\//);

  await app.go("Settings");
  await app.press("Delete account").click();
  await app.choose(/^I understand/, app.dialog, "checkbox");
  const erase = app.press("Delete account", app.dialog);
  await erase.click();
  await expect(password).toBeFocused();
  await password.fill("not the right password");
  await erase.click();
  await expect(app.dialog).toContainText("Your current password is not right.");
  await expect(page).toHaveURL(/settings/);
  await password.fill(PASSWORD);
  await erase.click();
  await expect(page).not.toHaveURL(/settings/);
  expect(await known(app)).toBeNull();
});
