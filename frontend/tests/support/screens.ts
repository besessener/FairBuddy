import { type BrowserContextOptions, expect } from "@playwright/test";

import {
  ask,
  NO_ROOM,
  playAccess,
  playStartPassword,
  refusal,
  ROOM,
  START_PASSWORD,
} from "./access";
import type { App } from "./app";
import { demo, DEMO_ENTRY, DEMO_FLAT, entries, groupPath } from "./demo";
import {
  CODE,
  joinGroup,
  newEmail,
  newGroup,
  newPerson,
  PASSWORD,
} from "./people";
import { givePasskey, pretendSensor, signInWithPassword } from "./passkeys";
import { picture } from "./picture";
import { pretendPush, turnOn } from "./push";
import { complete, type Device, TRIAL } from "./test";

type Size = "phone" | "desktop";
/** Whose browser it is: a visitor, somebody without an account, or somebody with one. */
type Start = "visitor" | "trial" | "account";

export interface Screen {
  name: string;
  /** A text of it, or the page is not there yet. */
  shows: string | RegExp;
  start?: Start;
  /** Only this layout has it. */
  only?: Size;
  open(app: App): Promise<void>;
  /** What the browser says about it, where that is not a refusal. */
  reports?: RegExp;
}

const STORAGE = {
  visitor: async () => undefined,
  trial: async () => TRIAL,
  account: async () => (await newPerson("Ada")).signedIn,
};

/** Opens a browser with this screen and waits until all of it is there. */
export async function show(
  { start = "visitor", open, shows }: Screen,
  device: Device,
  options: BrowserContextOptions,
): Promise<App> {
  const app = await device({
    reducedMotion: "reduce",
    storageState: await STORAGE[start](),
    ...options,
  });
  await open(app);
  const text = app.page.getByText(shows).filter({ visible: true });
  await expect(text.first()).toBeVisible();
  await complete(app.page);
  return app;
}

const MISSING = "01JGDEM0E0000000000000ZZZZ";
const HOME = "groups/?demo=1";
const FRIENDS = "friends/?demo=1";
const SETTINGS = "settings/?demo=1";
const settings = demo({ view: "settings" });
const newEntry = demo({ new: true });

/** An address, and what to press there one after the other. */
const at =
  (path: string, ...presses: (string | RegExp)[]) =>
  async (app: App) => {
    await app.open(path);
    for (const name of presses) await app.press(name).click();
  };
/** The same with the last press inside the open dialog. */
const inDialog =
  (path: string, opener: string | RegExp, name: string | RegExp) =>
  async (app: App) => {
    await at(path, opener)(app);
    await app.press(name, app.dialog).click();
  };
const split =
  (mode: string | RegExp, act?: (app: App) => Promise<void>) =>
  async (app: App) => {
    await app.open(newEntry);
    await app.typeAmount("48.60");
    const rows = await app.openSplit();
    await app.choose(mode, rows.getByRole("group", { name: "How to split" }));
    await act?.(app);
  };

const HOME_SCREENS: Screen[] = [
  { name: "home", shows: /Latest activity|You owe/, open: at(HOME) },
  {
    name: "new group",
    shows: "Name of the group",
    open: at(`${HOME}&create=1`),
  },
  {
    name: "picture of a new group",
    shows: "Picture of the group",
    open: async (app) => {
      await app.open(`${HOME}&create=1`);
      await app.dialog.getByRole("button", { name: /emoji/i }).click();
    },
  },
  {
    name: "activity",
    shows: "Ben paid you",
    open: at("activity/?demo=1"),
  },
  { name: "friends", shows: "no account yet", open: at(FRIENDS) },
  {
    name: "a friend",
    shows: "Shared groups",
    open: async (app) => {
      await app.open(FRIENDS);
      await app.page.getByRole("link", { name: /^Mia/ }).click();
    },
  },
  {
    name: "add a friend",
    shows: "Which group?",
    open: at(FRIENDS, "Add friend"),
  },
  { name: "settings", shows: "Accent colour", open: at(SETTINGS) },
  {
    name: "profile",
    shows: "Your profile",
    open: at(SETTINGS, /^Change: Profile/),
  },
  {
    name: "photo of me",
    shows: /^Drag the photo/,
    open: async (app) => {
      await at(SETTINGS, /^Change: Profile/)(app);
      await app.givePhoto(picture());
    },
  },
  {
    name: "PayPal details",
    shows: "PayPal.Me name or link",
    open: at(SETTINGS, "Add: PayPal"),
  },
  {
    name: "bank details",
    shows: "Account holder",
    open: at(SETTINGS, "Add: Bank transfer"),
  },
  {
    name: "wrong bank details",
    shows: "Enter the name on the account.",
    open: async (app) => {
      await at(SETTINGS, "Add: Bank transfer")(app);
      await app.dialog.getByLabel("IBAN").fill("DE00 1234");
      await app.press("Save", app.dialog).click();
    },
  },
];

const GROUP_SCREENS: Screen[] = [
  {
    name: "group with a message",
    shows: "from Ben confirmed.",
    open: async (app) => {
      await app.open(demo());
      await app.press("Got it").click();
    },
  },
  {
    name: "balances with a reason",
    shows: "even if you never bought anything from each other",
    open: async (app) => {
      await app.open(demo());
      await app.showBalances();
      await app.page.getByText("Why these payments?").first().click();
    },
  },
  {
    name: "what a balance is made of",
    shows: "What it is made of",
    open: async (app) => {
      await app.open(demo());
      const balances = await app.showBalances();
      await balances.getByRole("button", { name: /^Mia/ }).click();
    },
  },
  {
    name: "group menu",
    shows: "Insights",
    only: "phone",
    open: at(demo(), "More"),
  },
  {
    name: "search",
    shows: "Travel insurance",
    only: "phone",
    open: at(demo(), "Search"),
  },
  {
    name: "filter",
    shows: "Money back",
    only: "phone",
    open: at(demo(), "Search", "Filter"),
  },
  {
    name: "filter by category",
    shows: "Accommodation",
    only: "desktop",
    open: at(demo(), "Category"),
  },
  {
    name: "filter by date",
    shows: "Any time",
    only: "desktop",
    open: at(demo(), "Date"),
  },
  {
    name: "view",
    shows: "Export CSV",
    only: "desktop",
    open: at(demo(), "View"),
  },
  {
    name: "a filtered list",
    shows: "Dinner at the harbour",
    open: at(demo({ cat: ["food"] })),
  },
  {
    name: "nothing found",
    shows: "Nothing matches",
    open: at(demo({ q: "zzzz" })),
  },
  {
    name: "chosen entries",
    shows: "2 selected",
    only: "desktop",
    open: async (app) => {
      await app.open(demo());
      const boxes = app.page.getByRole("checkbox", { name: /^Select .+, / });
      await boxes.nth(0).check();
      await boxes.nth(1).check();
    },
  },
  {
    name: "command palette",
    shows: "split equally between 4",
    only: "desktop",
    open: async (app) => {
      await app.open(demo());
      await app.page.keyboard.press("Control+k");
      await app.dialog.getByRole("combobox").fill("pizza 24.50 @mia");
    },
  },
  {
    name: "shortcuts",
    shows: "Keyboard shortcuts",
    only: "desktop",
    open: async (app) => {
      await app.open(demo());
      await app.entry("Souvenirs").waitFor();
      await app.page.keyboard.press("?");
    },
  },
  {
    name: "invite in the example",
    shows: "They need no account.",
    open: at(demo(), "Invite"),
  },
  {
    name: "insights",
    shows: "Largest expenses",
    open: at(demo({ view: "insights" })),
  },
  {
    name: "insights as a table",
    shows: "Show as chart",
    open: at(demo({ view: "insights" }), "Show as table"),
  },
  {
    name: "activity of a group",
    shows: "Ben paid you",
    open: at(demo({ view: "activity" })),
  },
  {
    name: "what repeats",
    shows: "Resume",
    open: at(demo({ g: DEMO_FLAT, view: "recurring" }), "Options for Rent"),
  },
  {
    name: "change what repeats",
    shows: "First day",
    open: async (app) => {
      await app.open(demo({ g: DEMO_FLAT, view: "recurring" }));
      await app.menu("Options for Rent", "Change");
    },
  },
  {
    name: "nothing repeats",
    shows: "Nothing repeats yet",
    open: at(demo({ view: "recurring" })),
  },
  { name: "group settings", shows: "Main currency", open: at(settings) },
  {
    name: "group picture",
    shows: "Emoji",
    open: at(settings, "Change emoji, colour and photo"),
  },
  {
    name: "usual split",
    shows: "Everybody pays the same.",
    open: at(settings, "Usual split"),
  },
  {
    name: "options of a member",
    shows: "Remove",
    open: at(settings, "What to do with Ben"),
  },
  { name: "add people", shows: "Just names.", open: at(settings, "Add") },
  {
    name: "leave a group",
    shows: "You still owe",
    open: at(settings, "Leave group"),
  },
  {
    name: "delete a group",
    shows: "14 entries go with it",
    open: at(settings, "Delete group"),
  },
  {
    name: "group without open money",
    shows: /All settled up|settled up/,
    open: at(demo({ g: DEMO_FLAT })),
  },
  {
    name: "group that is not there",
    shows: "no longer exists",
    open: at(demo({ g: MISSING })),
  },
];

const ENTRY_SCREENS: Screen[] = [
  {
    name: "entry with its history",
    shows: "Added by",
    open: at(demo({ e: DEMO_ENTRY }), /^History/),
  },
  {
    name: "entry menu",
    shows: "Duplicate",
    open: at(demo({ e: DEMO_ENTRY }), "More options"),
  },
  {
    name: "entry that is not there",
    shows: "no longer here",
    open: at(demo({ e: MISSING })),
  },
  {
    name: "editor of an entry that is not there",
    shows: "no longer here",
    open: at(demo({ e: MISSING, edit: true })),
  },
  {
    name: "editor of a payment",
    shows: "no longer here",
    open: at(
      demo({
        e: entries.find(({ kind }) => kind === "payment")!.id,
        edit: true,
      }),
    ),
  },
  {
    name: "editor",
    shows: /= €54\.50|One cent more/,
    open: async (app) => {
      await app.open(newEntry);
      await app.typeAmount("48+6.5");
      await app.title.fill("Pizza");
    },
  },
  {
    name: "editor without an amount",
    shows: "Enter an amount first.",
    open: async (app) => {
      await app.open(newEntry);
      await app.pressAnyway(app.save);
    },
  },
  {
    name: "repeating since too long ago",
    shows: "at most one year ago",
    only: "desktop",
    open: async (app) => {
      await app.open(newEntry);
      await app.typeAmount("80");
      await app.title.fill("Rent");
      await app.choose(
        "Monthly",
        app.page.getByRole("group", { name: "Repeat" }),
      );
      await app.page.getByRole("textbox", { name: "Date" }).fill("2024-01-01");
      await app.save.click();
    },
  },
  {
    name: "edit an entry",
    shows: /Dinner at the harbour|Edit expense/,
    open: at(demo({ e: DEMO_ENTRY, edit: true })),
  },
  {
    name: "who paid",
    shows: "Who paid?",
    only: "phone",
    open: at(newEntry, "Paid by You"),
  },
  {
    name: "several payers",
    shows: "One person paid",
    only: "phone",
    open: inDialog(newEntry, "Paid by You", "Several people paid"),
  },
  {
    name: "split equally",
    shows: "Select none",
    only: "phone",
    open: split("Equal"),
  },
  {
    name: "split by shares",
    shows: "For couples and children",
    open: split("Shares"),
  },
  {
    name: "split by amounts, not finished",
    shows: "left",
    open: split("Amounts", async (app) => {
      for (const name of ["You", "Ben", "Mia", "Jonas"]) {
        await app.page
          .getByRole("textbox", { name: `Amount for ${name}` })
          .fill("5");
      }
    }),
  },
  {
    name: "split by percent",
    shows: "Rows you leave empty",
    open: split("Percent"),
  },
  {
    name: "split by items",
    shows: "Add item",
    open: split("Items"),
  },
  {
    name: "paste a receipt",
    shows: "Text of the receipt",
    open: split("Items", (app) => app.press("Paste a receipt").click()),
  },
  {
    name: "category",
    shows: "Accommodation",
    only: "phone",
    open: at(newEntry, /^Category/),
  },
  { name: "currency", shows: "US Dollar", open: at(newEntry, /^Currency/) },
  {
    name: "date",
    shows: "Another day",
    only: "phone",
    open: at(newEntry, /^Date/),
  },
  { name: "note", shows: "Done", only: "phone", open: at(newEntry, "Note") },
  {
    name: "repeat",
    shows: "Next: July 15, 2026",
    only: "phone",
    open: async (app) => {
      await at(newEntry, "Repeat")(app);
      await app.choose("Monthly", app.dialog);
    },
  },
  {
    name: "pay by bank",
    shows: "DE89 3704 0044 0532 0130 00",
    open: async (app) => {
      await at(demo(), /Settle up/)(app);
    },
  },
  {
    name: "pay without details",
    shows: "Mia hasn't added PayPal",
    open: async (app) => {
      await at(demo(), /Settle up/)(app);
      await app.choose("PayPal");
    },
  },
  {
    name: "larger code",
    shows: "Turn up the brightness",
    open: async (app) => {
      await at(demo(), /Settle up/)(app);
      await app.press("Larger").click();
    },
  },
  {
    name: "another payment",
    shows: "Who paid whom?",
    open: async (app) => {
      await app.open(demo());
      await app.showBalances();
      await app.press("Record another payment").click();
    },
  },
];

/** Signs in by hand as somebody with one group and passkeys on other devices. */
async function enterWithPasskeys(app: App, count: number): Promise<void> {
  const ada = await newPerson("Ada");
  await newGroup(ada, "Cabin", ["Ben"]);
  for (let number = 0; number < count; number += 1) {
    await givePasskey(ada, `passkey${number}`);
  }
  await pretendSensor(app.page);
  await app.open("login/");
  await app.choose(/^Stay signed in/, app.page, "checkbox");
  await signInWithPassword(app, ada.email);
  await app.page.waitForURL(/groups/);
}
async function openPasskeys(app: App, count: number): Promise<void> {
  await enterWithPasskeys(app, count);
  await app.go("Settings");
  await app.press("Passkeys").click();
}

const PASSKEY_SCREENS: Screen[] = [
  {
    name: "sign in where a passkey was used",
    shows: "Another account",
    open: async (app) => {
      await pretendSensor(app.page);
      await app.page.addInitScript(() =>
        localStorage.setItem(
          "fairbuddy.passkey",
          JSON.stringify({
            user: "ada",
            email: "maximiliane-charlotte.obermeier@mail.example.com",
            passkeys: [],
          }),
        ),
      );
      await app.open("login/");
    },
  },
  {
    name: "no passkey for the address",
    shows: "No passkey for this address",
    open: async (app) => {
      const { email } = await newPerson("Ada");
      await pretendSensor(app.page);
      await app.open("login/");
      await app.page.getByLabel("Email").fill(email);
      await app.press("Sign in with passkey").click();
    },
  },
  {
    name: "offer of a passkey",
    shows: "Sign in faster next time",
    open: (app) => enterWithPasskeys(app, 0),
  },
  {
    name: "no passkeys",
    shows: "No passkeys yet",
    open: (app) => openPasskeys(app, 0),
  },
  {
    name: "passkeys",
    shows: "Added on",
    open: (app) => openPasskeys(app, 2),
  },
  {
    name: "remove a passkey",
    shows: "Remove this passkey?",
    open: async (app) => {
      await openPasskeys(app, 1);
      await app.press(/^Remove: /, app.dialog).click();
    },
  },
  {
    name: "a passkey was removed",
    shows: "signed in stay signed in",
    open: async (app) => {
      await openPasskeys(app, 2);
      await app.press(/^Remove: /, app.dialog).click();
      await app.press("Remove", app.dialog).click();
    },
  },
  {
    name: "sign out everywhere with passkeys",
    shows: "You have 2 passkeys.",
    open: async (app) => {
      await enterWithPasskeys(app, 2);
      await app.go("Settings");
      await app.press("Sign out everywhere").click();
    },
  },
  {
    name: "password before a passkey",
    shows: "You signed in a while ago",
    open: async (app) => {
      await openPasskeys(app, 0);
      await app.page.clock.setSystemTime(Date.now() + 15 * 60_000);
      await app.press("Add passkey", app.dialog).click();
    },
  },
  {
    name: "forgotten password with passkeys",
    shows: "You also have 1 passkey.",
    open: async (app) => {
      const ada = await newPerson("Ada");
      await givePasskey(ada, "passkey");
      await pretendSensor(app.page);
      await app.open("login/?mode=forgot");
      await app.page.getByLabel("Email").fill(ada.email);
      await app.press("Send code").click();
      await app.page.getByLabel("Code from the email").fill(CODE);
      await app.page.getByLabel("New password").fill(`${PASSWORD} 2`);
      await app.press("Set new password").click();
    },
  },
  {
    name: "new password with passkeys",
    shows: "You also have 2 passkeys",
    open: async (app) => {
      await enterWithPasskeys(app, 2);
      await app.go("Settings");
      await app.press("Change: Password").click();
      await app.dialog.getByLabel("Current password").fill(PASSWORD);
      await app.dialog.getByLabel("New password").fill(`${PASSWORD} 2`);
      await app.press("Change password", app.dialog).click();
    },
  },
];

/** Signs in by hand as somebody who shares a group with somebody else, in a browser that has notifications. */
async function enterWithPushes(
  app: App,
  { stays = true, permission }: { stays?: boolean; permission?: "denied" } = {},
): Promise<string> {
  const [ada, ben] = await Promise.all([newPerson("Ada"), newPerson("Ben")]);
  const { id } = await newGroup(ada, "Cabin");
  await joinGroup(ben, ada, id);
  await pretendPush(app.page, permission);
  await app.open("login/");
  await app.page
    .getByRole("checkbox", { name: /^Stay signed in/ })
    .setChecked(stays);
  await signInWithPassword(app, ada.email);
  await app.page.waitForURL(/groups/);
  return id;
}

const PUSH_SCREENS: Screen[] = [
  {
    name: "notifications off",
    shows: "On this device",
    open: async (app) => {
      await enterWithPushes(app);
      await app.go("Settings");
    },
  },
  {
    name: "notifications on",
    shows: "On this device",
    open: async (app) => {
      await enterWithPushes(app);
      await turnOn(app);
    },
  },
  {
    name: "notifications blocked",
    shows: "Blocked in this browser",
    open: async (app) => {
      await enterWithPushes(app, { permission: "denied" });
      await app.go("Settings");
    },
  },
  {
    name: "notifications without staying signed in",
    shows: "Only if you stay signed in",
    open: async (app) => {
      await enterWithPushes(app, { stays: false });
      await app.go("Settings");
    },
  },
  {
    name: "notifications in Safari on an iPhone",
    shows: "Only from the home screen",
    open: async (app) => {
      await enterWithPushes(app);
      await app.page.evaluate(() => {
        Reflect.deleteProperty(window, "PushManager");
        Object.assign(navigator, { standalone: false });
      });
      await app.go("Settings");
    },
  },
  {
    name: "offer of notifications",
    shows: "Get a notification when",
    open: async (app) => {
      await enterWithPushes(app);
      await app.go("Activity");
    },
  },
  {
    name: "group settings of an account",
    shows: "Mute",
    open: async (app) => {
      const id = await enterWithPushes(app);
      await app.open(groupPath({ g: id, view: "settings" }));
    },
  },
];

const ASKING = { email: newEmail("mia"), name: "Mia from the choir" };
const REQUEST = { json: ASKING };
const signUpWithout =
  (answers: Parameters<typeof playAccess>[1]) => async (app: App) => {
    await playAccess(app.page, answers);
    await app.open("login/?mode=signup");
  };
const openAsOwner = async (app: App) => {
  await playAccess(app.page, { GET: REQUEST });
  await app.open("allow/#AAAAAAAAAAAAAAAAAAAAAA");
};
const allowed =
  (POST: Parameters<typeof playAccess>[1]["POST"]) => async (app: App) => {
    await openAsOwner(app);
    await playAccess(app.page, { POST });
    await app.press("Allow").click();
  };

/** Where the number of accounts is limited. */
const ACCESS_SCREENS: Screen[] = [
  {
    name: "ask for access",
    shows: "room for 100 people",
    open: signUpWithout({ GET: ROOM }),
  },
  {
    name: "ask for access with nothing filled in",
    shows: "Tell us who you are.",
    open: async (app) => {
      await signUpWithout({ GET: ROOM })(app);
      await app.press("Ask for access", app.page.getByRole("main")).click();
    },
  },
  {
    name: "asked for access",
    shows: "We got your request",
    open: async (app) => {
      await signUpWithout({ GET: ROOM, POST: { status: 202, json: {} } })(app);
      await ask(app, ASKING.email, ASKING.name);
    },
  },
  {
    name: "no room for another account",
    shows: "All places are taken",
    open: signUpWithout({ GET: NO_ROOM }),
  },
  {
    name: "the first password",
    shows: "Choose your password",
    open: async (app) => {
      await playStartPassword(app.page);
      await app.open("login/");
      await signInWithPassword(app, ASKING.email, START_PASSWORD);
    },
  },
  {
    name: "somebody asks for access",
    shows: "Mia from the choir",
    open: openAsOwner,
  },
  {
    name: "somebody asks, and there is no room",
    shows: "Raise the limit",
    open: allowed(refusal(409, "limit_reached")),
  },
  {
    name: "somebody is let in",
    shows: "Done, Mia from the choir is in",
    open: allowed({ json: { sent: true } }),
  },
  {
    name: "somebody has an account already",
    shows: "Mia from the choir already has an account",
    open: allowed({ json: { sent: false } }),
  },
  {
    name: "a request that cannot be loaded",
    shows: "We couldn't load this request",
    reports: /status of 500/,
    open: async (app) => {
      await playAccess(app.page, { GET: { status: 500, json: {} } });
      await app.open("allow/#AAAAAAAAAAAAAAAAAAAAAA");
    },
  },
  {
    name: "a request that is gone",
    shows: "This link no longer works",
    open: at("allow/"),
  },
];

const VISITOR_SCREENS: Screen[] = (
  [
    { name: "landing", shows: "Try it without an account", open: at("./") },
    { name: "sign in", shows: "Stay signed in", open: at("login/") },
    {
      name: "sign in with nothing filled in",
      shows: "Enter your password.",
      open: async (app) => {
        await app.open("login/");
        await app.press("Sign in", app.page.getByRole("main")).click();
      },
    },
    {
      name: "create an account",
      shows: "At least 12 characters",
      open: at("login/?mode=signup"),
    },
    {
      name: "forgotten password",
      shows: "Tell us your email",
      open: at("login/?mode=forgot"),
    },
    {
      name: "code",
      shows: "Enter the code",
      open: async (app) => {
        const { page } = app;
        await app.open("login/?mode=signup");
        await page.getByLabel("Email").fill(newEmail("screens"));
        await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
        await app.press("Create account", page.getByRole("main")).click();
        await page.getByLabel("Code from the email").fill(CODE.slice(1));
      },
    },
    {
      name: "invite that does not work",
      shows: "no longer works",
      open: at("join/#nope"),
    },
    {
      name: "invite from a friend",
      shows: "Ada invites you",
      open: async (app) => {
        const host = await newPerson("Ada");
        const { id } = await newGroup(host, "Cabin", ["Ben"]);
        const { code } = await host.api.getInvite(id, false);
        await app.open(`join/#${code}`);
      },
    },
    { name: "privacy", shows: "What is stored", open: at("privacy/") },
    {
      name: "wrong address",
      shows: "does not add up",
      open: at("nothing-here/"),
    },
  ] satisfies Screen[]
).map((screen) => ({ ...screen, start: "visitor" }));

const EMPTY_SCREENS: Screen[] = [
  {
    name: "home without groups",
    shows: "What are you sharing?",
    start: "trial",
    open: at("groups/"),
  },
  {
    name: "home with several who owe me",
    shows: "4 payments",
    start: "trial",
    open: async (app) => {
      await app.startGroup({
        name: "Cabin",
        me: "Robin",
        people: ["Kim", "Lee", "Mia", "Tom"],
      });
      await app.addExpense("100", "Firewood");
      await app.go("Groups");
    },
  },
  {
    name: "friends without friends",
    shows: "one tap away",
    start: "trial",
    open: at("friends/"),
  },
  {
    name: "activity without entries",
    shows: "What happens in your groups",
    start: "trial",
    open: at("activity/"),
  },
  {
    name: "group without entries",
    shows: "Who paid first?",
    start: "trial",
    open: (app) =>
      app.startGroup({
        name: "Weekend in the mountains near Bregenz",
        me: "Robin",
        people: ["Maximiliane-Charlotte", "Tom"],
      }),
  },
  {
    name: "group with nobody else",
    shows: "Just you so far",
    start: "trial",
    open: (app) => app.startGroup({ name: "Oslo", me: "Robin" }),
  },
  {
    name: "delete everything on this device",
    shows: "There is no copy elsewhere",
    start: "trial",
    open: at("settings/", "Delete everything on this device"),
  },
];

const ACCOUNT_SCREENS: Screen[] = (
  [
    {
      name: "settings of an account",
      shows: "Sign out everywhere",
      open: at("settings/"),
    },
    {
      name: "change the email",
      shows: "New email",
      open: at("settings/", "Change: Email"),
    },
    {
      name: "change the password",
      shows: "Current password",
      open: at("settings/", "Change: Password"),
    },
    {
      name: "sign out",
      shows: "Your groups stay in your account.",
      open: at("settings/", "Sign out"),
    },
    {
      name: "delete the account",
      shows: "I understand",
      open: at("settings/", "Delete account"),
    },
    {
      name: "invite with a code",
      shows: "Reset link",
      open: async (app) => {
        await app.open("groups/");
        await app.press("Something else").click();
        await app.createGroup({ name: "Cabin" });
        await app.press("Invite").click();
      },
    },
  ] satisfies Screen[]
).map((screen) => ({ ...screen, start: "account" }));

/** Every screen, dialog, error and empty state of the app. The tests of layout and access share it. */
const SCREENS: Screen[] = [
  ...HOME_SCREENS,
  ...GROUP_SCREENS,
  ...ENTRY_SCREENS,
  ...VISITOR_SCREENS,
  ...ACCESS_SCREENS,
  ...PASSKEY_SCREENS,
  ...PUSH_SCREENS,
  ...EMPTY_SCREENS,
  ...ACCOUNT_SCREENS,
];

export const screensFor = (size: Size): Screen[] =>
  SCREENS.filter(({ only }) => !only || only === size);
