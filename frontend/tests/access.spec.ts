import {
  ask,
  LIMITED_API,
  NO_ROOM,
  playAccess,
  refusal,
  ROOM,
  setLimit,
  START_PASSWORD,
  takeMails,
  goToLimitedApi,
} from "./support/access";
import type { App } from "./support/app";
import { signInWithPassword } from "./support/passkeys";
import {
  CODE,
  newEmail,
  newGroup,
  newPerson,
  PASSWORD,
} from "./support/people";
import { expect, test } from "./support/test";

const OWN_PASSWORD = "amber bicycle north 7";
const heading = (app: App, name: string) =>
  app.page.getByRole("heading", { level: 1, name });

// One after the other, because they share a server and each sets the limit it needs.
test.describe.configure({ mode: "default" });

/** Asks for access and returns the link in the email to the owner of the site. */
async function askAndTakeLink(app: App, email: string): Promise<string> {
  await app.open("login/?mode=signup");
  await ask(app, email, "Mia");
  await expect(heading(app, "We got your request")).toBeVisible();
  const mail = (await takeMails()).find(({ text }) => text.includes(email));
  return /allow\/#\S+/.exec(mail!.text)![0];
}

/** A group of somebody who was here before the limit, and its invite. */
async function newInvite() {
  await setLimit(null);
  const ada = await newPerson("Ada", LIMITED_API);
  const { id } = await newGroup(ada, "Cabin", ["Ben"]);
  const { code } = await ada.api.getInvite(id, false);
  return { ada, id, code };
}

/** The page of the owner, in another browser. */
async function openAsOwner(
  device: () => Promise<App>,
  link: string,
): Promise<App> {
  const owner = await device();
  await goToLimitedApi(owner);
  await owner.open(link);
  return owner;
}

async function followInvite(app: App, code: string): Promise<void> {
  await app.open(`join/#${code}`);
  await app.press("Continue with email").click();
  await expect(app.page.getByLabel("Password", { exact: true })).toBeVisible();
}

async function createAccount(app: App, email: string): Promise<void> {
  const main = app.page.getByRole("main");
  await app.page.getByLabel("Email").fill(email);
  await app.page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await app.press("Create account", main).click();
}

test.describe("with a limit", () => {
  test.beforeEach(async ({ app }) => {
    await goToLimitedApi(app);
    await setLimit(100);
    await takeMails();
  });

  test("somebody asks, the owner allows it, and they choose a password", async ({
    app,
    device,
    page,
    watch,
  }) => {
    // The browser reports the refused password, and the link that was used, itself.
    watch.allow(/status of 4\d\d/);
    const email = newEmail("mia");
    const link = await askAndTakeLink(app, email);

    const owner = await openAsOwner(device, link);
    await expect(owner.page.getByText("Mia", { exact: true })).toBeVisible();
    await expect(owner.page.getByText(email)).toBeVisible();
    await expect(owner.page.locator('meta[name="robots"]')).toHaveAttribute(
      "content",
      /noindex/,
    );
    // Mail programs open links by themselves, so looking at the page lets nobody in.
    await app.open("login/");
    await signInWithPassword(app, email, START_PASSWORD);
    await expect(page.getByRole("alert").first()).toBeVisible();

    await owner.press("Allow").click();
    const done = heading(owner, "Done, Mia is in");
    await expect(done).toBeFocused();
    await expect(owner.page.getByText(`on its way to ${email}`)).toBeVisible();
    await expect(owner.page).toHaveURL(/\/allow\/$/);
    const gone = heading(owner, "This link no longer works");
    // In a tab that shows the page already, only the part after the # changes.
    await owner.open("allow/#AAAAAAAAAAAAAAAAAAAAAA");
    await expect(gone).toBeVisible();
    await owner.page.goto("about:blank");
    await owner.open(link);
    await expect(gone).toBeVisible();

    await app.open("login/");
    await signInWithPassword(app, email, START_PASSWORD);
    await expect(heading(app, "Choose your password")).toBeFocused();
    // Back leads to the form, and nothing has been used up.
    await page.goBack();
    await expect(heading(app, "Sign in")).toBeVisible();
    await signInWithPassword(app, email, START_PASSWORD);
    const save = app.press("Save and sign in");
    await page.getByLabel("New password").fill("too short");
    await save.click();
    await expect(page.getByLabel("New password")).toBeFocused();
    await page.getByLabel("New password").fill(OWN_PASSWORD);
    await save.click();
    await expect(page).toHaveURL(/\/groups\//);
    await expect(app.press("Trip")).toBeVisible();

    const later = await device();
    await goToLimitedApi(later);
    await later.open("login/");
    await signInWithPassword(later, email, OWN_PASSWORD);
    await expect(later.page).toHaveURL(/\/groups\//);
  });

  test("whoever has an account already gets no email", async ({
    app,
    device,
    page,
  }) => {
    await setLimit(null);
    const { email } = await newPerson("Mia", LIMITED_API);
    await setLimit(100);
    // Everybody reads the same, or strangers would learn who has an account.
    const link = await askAndTakeLink(app, email);
    await expect(
      page.getByText("If you already have an account, no email comes"),
    ).toBeVisible();

    const owner = await openAsOwner(device, link);
    await owner.press("Allow").click();
    await expect(heading(owner, "Mia already has an account")).toBeFocused();
    await expect(owner.page.getByText("no email was sent")).toBeVisible();
    await expect(owner.page).toHaveURL(/\/allow\/$/);

    await app.press("Sign in", page.getByRole("main")).click();
    await signInWithPassword(app, email);
    await expect(page).toHaveURL(/\/groups\//);
  });

  test("a wrong address is corrected without typing the name again", async ({
    app,
    page,
  }) => {
    const wrong = newEmail("mai");
    await askAndTakeLink(app, wrong);
    await app.press("Wrong address?").click();
    await expect(heading(app, "Ask for access")).toBeFocused();
    await expect(page.getByLabel("Email")).toHaveValue(wrong);
    await expect(page.getByLabel("Your name")).toHaveValue("Mia");
    const right = newEmail("mia");
    await page.getByLabel("Email").fill(right);
    await app.press("Ask for access", page.getByRole("main")).click();
    await expect(page.getByText(right)).toBeVisible();
  });

  test("the focus moves only when somebody goes on", async ({ app, page }) => {
    await app.open("login/?mode=signup");
    await expect(heading(app, "Ask for access")).toBeVisible();
    await expect(page.locator(":focus")).toHaveCount(0);
    const main = page.getByRole("main");
    await app.press("Sign in", main).click();
    await expect(heading(app, "Sign in")).toBeFocused();
    await app.press("Create account", main).click();
    await expect(heading(app, "Ask for access")).toBeFocused();
  });

  test("whoever has an invite is in right away", async ({ app, page }) => {
    const { code } = await newInvite();
    await setLimit(100);
    await followInvite(app, code);
    await createAccount(app, newEmail("ben"));
    await page.getByLabel("Code from the email").fill(CODE);
    await expect(page).toHaveURL(/\/join\//);
    await expect(page.getByText("Who are you in this group?")).toBeVisible();
    expect(await takeMails()).toEqual([]);
  });

  test("an invite that ended meanwhile leads to asking", async ({
    app,
    page,
    watch,
  }) => {
    watch.allow(/status of 400/);
    const { ada, id, code } = await newInvite();
    await setLimit(100);
    await followInvite(app, code);
    await ada.api.getInvite(id, true);
    const email = newEmail("ben");
    await createAccount(app, email);
    await expect(heading(app, "Ask for access")).toBeFocused();
    await expect(
      page.getByRole("main").getByText("needs an invite that still works"),
    ).toBeVisible();
    await expect(page.getByLabel("Email")).toHaveValue(email);
    // It was forgotten, so the next visit does not run into it again.
    await page.reload();
    await expect(heading(app, "Ask for access")).toBeVisible();
  });

  for (const asksFirst of [false, true]) {
    test(`an invite that ended is nothing to go back to after signing in${asksFirst ? ", also after asking" : ""}`, async ({
      app,
      page,
      watch,
    }) => {
      watch.allow(/status of 400/);
      const { ada, id, code } = await newInvite();
      await setLimit(100);
      await followInvite(app, code);
      await ada.api.getInvite(id, true);
      const email = newEmail("ben");
      await createAccount(app, email);
      await expect(heading(app, "Ask for access")).toBeFocused();
      if (asksFirst) {
        await ask(app, email, "Ben");
        await expect(heading(app, "We got your request")).toBeVisible();
      }
      await app.press("Sign in", page.getByRole("main")).click();
      await expect(heading(app, "Sign in")).toBeFocused();
      await expect(page.getByText("Back to the invite")).toHaveCount(0);
      await signInWithPassword(app, ada.email);
      await expect(page).toHaveURL(/\/groups\//);
    });
  }

  test("an invite that ended, and there is no room", async ({
    app,
    page,
    watch,
  }) => {
    watch.allow(/status of 400/);
    const { ada, id, code } = await newInvite();
    await setLimit(1);
    await followInvite(app, code);
    await ada.api.getInvite(id, true);
    await createAccount(app, newEmail("ben"));
    await expect(heading(app, "All places are taken")).toBeFocused();
    await expect(
      page.getByRole("main").getByText("An invite does not help at the moment"),
    ).toBeVisible();
    // Nobody can ask here, so nothing may say so.
    await expect(page.getByText("ask for access")).toHaveCount(0);
  });

  test("an invite that ended, and nobody can say who may sign up", async ({
    app,
    page,
    watch,
  }) => {
    watch.allow(/status of [45]00/);
    const { ada, id, code } = await newInvite();
    await setLimit(100);
    await followInvite(app, code);
    await ada.api.getInvite(id, true);
    await playAccess(page, { GET: { status: 500, json: {} } });
    const email = newEmail("ben");
    await createAccount(app, email);
    await expect(
      page.getByRole("main").getByText("Open the link of a new one"),
    ).toBeVisible();
    // The field that had the focus is gone.
    await expect(heading(app, "Create account")).toBeFocused();
    await expect(page.getByText("ask for access")).toHaveCount(0);
    await expect(app.press("Back to the invite")).toHaveCount(0);
    // The next try asks again.
    await playAccess(page, { GET: ROOM });
    await createAccount(app, email);
    await expect(heading(app, "Ask for access")).toBeFocused();
  });

  test("the last place is gone for everybody", async ({
    app,
    device,
    page,
    watch,
  }) => {
    watch.allow(/status of 40[09]/);
    const link = await askAndTakeLink(app, newEmail("mia"));
    const { code } = await newInvite();
    await setLimit(1);

    await app.open("login/?mode=signup");
    await expect(heading(app, "All places are taken")).toBeVisible();
    await followInvite(app, code);
    await createAccount(app, newEmail("ben"));
    await expect(heading(app, "All places are taken")).toBeFocused();
    await app.press("Try it without an account").click();
    await expect(page).toHaveURL(/\/groups\//);

    const owner = await openAsOwner(device, link);
    await owner.press("Allow").click();
    await expect(heading(owner, "All places are taken")).toBeFocused();
    await expect(owner.press("Allow")).toHaveCount(0);
    // The request stays until there is room.
    await setLimit(100);
    await owner.page.reload();
    await owner.press("Allow").click();
    await expect(heading(owner, "Done, Mia is in")).toBeVisible();
  });

  test("the start password cannot be forgotten before it was used", async ({
    app,
    device,
    page,
    watch,
  }) => {
    watch.allow(/status of 400/);
    const email = newEmail("mia");
    const link = await askAndTakeLink(app, email);
    const owner = await openAsOwner(device, link);
    await owner.press("Allow").click();
    await expect(heading(owner, "Done, Mia is in")).toBeVisible();

    await app.open("login/?mode=forgot");
    await page.getByLabel("Email").fill(email);
    await app.press("Send code").click();
    await expect(page.getByRole("alert").first()).toContainText(
      "start password from our email",
    );
  });

  test("whoever lost the start password asks again, also with an invite", async ({
    app,
    device,
    page,
    watch,
  }) => {
    watch.allow(/status of 400/);
    const { code } = await newInvite();
    await setLimit(100);
    const email = newEmail("mia");
    const owner = await openAsOwner(device, await askAndTakeLink(app, email));
    await owner.press("Allow").click();
    await expect(heading(owner, "Done, Mia is in")).toBeVisible();

    await followInvite(app, code);
    const main = page.getByRole("main");
    await app.press("Sign in", main).click();
    await app.press("Forgot password?", main).click();
    await page.getByLabel("Email").fill(email);
    await app.press("Send code").click();
    await expect(main.getByRole("alert")).toContainText("ask for access again");
    await app.press("Sign in", main).click();
    await app.press("Create account", main).click();
    await expect(heading(app, "Ask for access")).toBeFocused();
    await ask(app, email, "Mia");
    await expect(heading(app, "We got your request")).toBeVisible();
    expect(await takeMails()).toHaveLength(1);

    // The invite still waits for them.
    await app.press("Sign in", main).click();
    await signInWithPassword(app, email, START_PASSWORD);
    await page.getByLabel("New password").fill(OWN_PASSWORD);
    await app.press("Save and sign in").click();
    await expect(page.getByText("Who are you in this group?")).toBeVisible();
  });

  test("the first password is kept only as long as somebody wants", async ({
    app,
    device,
    page,
  }) => {
    const email = newEmail("mia");
    const owner = await openAsOwner(device, await askAndTakeLink(app, email));
    await owner.press("Allow").click();
    await expect(heading(owner, "Done, Mia is in")).toBeVisible();

    await app.open("login/");
    await page
      .getByRole("checkbox", { name: /^Stay signed in/ })
      .setChecked(false);
    await signInWithPassword(app, email, START_PASSWORD);
    await page.getByLabel("New password").fill(OWN_PASSWORD);
    await app.press("Save and sign in").click();
    await expect(app.press("Trip")).toBeVisible();
    await app.open("login/");
    await expect(heading(app, "Sign in")).toBeVisible();
  });

  test("about says how many people there is room for", async ({ device }) => {
    await setLimit(null);
    const ada = await newPerson("Ada", LIMITED_API);
    await setLimit(100);
    const app = await device({ storageState: ada.signedIn });
    await goToLimitedApi(app);
    await app.open("settings/");
    await expect(app.page.getByText("with room for 100 people")).toBeVisible();
  });
});

for (const [what, status, code, when] of [
  ["too many people ask today", 429, "too_many", "tomorrow"],
  ["the server is busy", 503, "busy", "in a moment"],
] as const) {
  test(`asking can wait: ${what}`, async ({ app, page, watch }) => {
    watch.allow(new RegExp(`status of ${status}`));
    await playAccess(page, { GET: ROOM, POST: refusal(status, code) });
    await app.open("login/?mode=signup");
    const email = newEmail("mia");
    await ask(app, email, "Mia");
    await expect(page.getByRole("alert").first()).toContainText(when);
    await expect(page.getByLabel("Email")).toHaveValue(email);
  });
}

const REQUEST = { json: { email: "mia@example.com", name: "Mia" } };

test("a request that cannot be loaded is loaded again", async ({
  app,
  page,
  watch,
}) => {
  watch.allow(/status of [45]0[04]/);
  await playAccess(page, { GET: { status: 500, json: {} } });
  await app.open("allow/#AAAAAAAAAAAAAAAAAAAAAA");
  await expect(heading(app, "We couldn't load this request.")).toBeVisible();
  await playAccess(page, { GET: REQUEST });
  await app.press("Try again").click();
  await expect(page.getByText("Mia", { exact: true })).toBeVisible();
  // Where the limit was removed, no request is left.
  await playAccess(page, { GET: refusal(404, "not_found") });
  await page.reload();
  await expect(heading(app, "This link no longer works")).toBeVisible();
});

test("allowing can wait when no email can be sent", async ({
  app,
  page,
  watch,
}) => {
  watch.allow(/status of 503/);
  await playAccess(page, { GET: REQUEST, POST: refusal(503, "busy") });
  await app.open("allow/#AAAAAAAAAAAAAAAAAAAAAA");
  await app.press("Allow").click();
  await expect(page.getByRole("alert").first()).toContainText("tomorrow");
  // The request is still there for the next try.
  await expect(app.press("Allow")).toBeEnabled();
  await expect(page).toHaveURL(/#A+$/);
});

test("allowing twice in a row counts once", async ({ app, page }) => {
  await playAccess(page, { GET: REQUEST });
  let answer: () => void = () => undefined;
  const isAnswered = new Promise<void>((resolve) => (answer = resolve));
  const sent: string[] = [];
  await page.route("**/public/access/*", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    sent.push(route.request().url());
    await isAnswered;
    await route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: { sent: true },
    });
  });
  await app.open("allow/#AAAAAAAAAAAAAAAAAAAAAA");
  await app.press("Allow").click();
  await app.press("One moment…").click();
  answer();
  await expect(heading(app, "Done, Mia is in")).toBeFocused();
  expect(sent).toHaveLength(1);
});

test("somebody else took the last place in the meantime", async ({
  app,
  page,
  watch,
}) => {
  watch.allow(/status of 409/);
  await playAccess(page, { GET: ROOM });
  await app.open("login/?mode=signup");
  await expect(heading(app, "Ask for access")).toBeVisible();
  await playAccess(page, { GET: NO_ROOM, POST: refusal(409, "limit_reached") });
  await ask(app, newEmail("mia"), "Mia");
  await expect(heading(app, "All places are taken")).toBeVisible();
});

test("the server refuses an address that looks fine to us", async ({
  app,
  page,
  watch,
}) => {
  watch.allow(/status of 422/);
  await playAccess(page, { GET: ROOM, POST: refusal(422, "invalid", "email") });
  await app.open("login/?mode=signup");
  await ask(app, "mia@example.com", "Mia");
  await expect(page.getByLabel("Email")).toBeFocused();
  await expect(page.getByText("Enter an email address")).toBeVisible();
});

test("nobody waits for an answer that does not come", async ({
  app,
  page,
  watch,
}) => {
  watch.allow(/status of 500/);
  await playAccess(page, { GET: { status: 500, json: {} } });
  await app.open("login/?mode=signup");
  await expect(page.getByLabel("Password", { exact: true })).toBeVisible();
});
