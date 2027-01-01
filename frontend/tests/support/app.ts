import { expect, type Locator, type Page } from "@playwright/test";

import { settled } from "./settled";

/** Below this width the phone layout is shown. */
const DESKTOP_FROM = 1024;
const KEYS: Record<string, string> = {
  ".": "decimal point",
  "+": "plus",
  "-": "minus",
  "*": "times",
  "/": "divided by",
};

export interface NewGroup {
  name: string;
  /** Asked only without a profile. */
  me?: string;
  people?: string[];
}

/** What people do in the app, in the words of the interface, on a phone as on a desktop. */
export class App {
  constructor(readonly page: Page) {}

  get isPhone(): boolean {
    return this.page.viewportSize()!.width < DESKTOP_FROM;
  }
  get dialog(): Locator {
    return this.page.getByRole("dialog");
  }
  get heading(): Locator {
    return this.page.getByRole("heading", { level: 1 });
  }
  get message(): Locator {
    return this.page.getByRole("region", { name: "Messages" });
  }
  get status(): Locator {
    return this.page.getByRole("complementary", { name: "Status" });
  }

  async open(path: string): Promise<void> {
    await this.page.goto(path);
    // The first heading is there with the content, not with the skeleton.
    await expect(this.heading).toBeAttached();
  }

  /** Until everything is there that somebody may open next: it comes a second after the page. */
  async loadedAhead(): Promise<void> {
    const count = () =>
      this.page.evaluate(() => performance.getEntriesByType("resource").length);
    let before = -1;
    const isDone = async () => {
      const files = await count();
      const isSame = files === before;
      before = files;
      return isSame;
    };
    await expect
      .poll(isDone, { intervals: [2000], timeout: 20_000 })
      .toBe(true);
  }

  /** With the links of the app: the example forgets what was changed when the page loads again. */
  async go(to: "Groups" | "Activity" | "Friends" | "Settings"): Promise<void> {
    const navigation = this.page.getByRole("navigation", { name: "FairBuddy" });
    const name = to === "Settings" ? /^You$|Settings$/ : new RegExp(`^${to}$`);
    await navigation.getByRole("link", { name }).click();
    await expect(this.page).toHaveURL(new RegExp(`/${to.toLowerCase()}/`));
    await expect(this.heading).toBeAttached();
  }
  /** Another form of the login page. Both have a field for the email, and what is typed into the old one can get lost. */
  async goToForm(
    name: "Sign in" | "Create account" | "Forgot password?",
  ): Promise<void> {
    await this.press(name, this.page.getByRole("main")).click();
    await expect(
      this.page.getByRole("heading", { level: 1, name, exact: true }),
    ).toBeFocused();
  }
  async goToGroup(name: string): Promise<void> {
    await this.go("Groups");
    await this.page
      .getByRole("main")
      .getByRole("link", { name: new RegExp(`^${name}`) })
      .click();
    await expect(this.heading).toHaveText(name);
  }
  /** Another part of the open group. */
  async goToView(
    name: "Insights" | "Repeating" | "Activity" | "Settings",
  ): Promise<void> {
    if (this.isPhone) return this.menu("More", name);
    const views = this.page.getByRole("navigation", {
      name: "Views of this group",
    });
    await views.getByRole("link", { name }).click();
  }

  /** The visible button or link of this name; a list behind an overlay stays in the page. */
  press(name: string | RegExp, scope: Page | Locator = this.page): Locator {
    const exact = typeof name === "string";
    return scope
      .getByRole("button", { name, exact })
      .or(scope.getByRole("link", { name, exact }))
      .filter({ visible: true })
      .first();
  }

  /** Says yes in a dialog that first asks the server how things stand: until then its button ignores every press. */
  async confirm(name: string): Promise<void> {
    const button = this.press(name, this.dialog);
    await expect(button).toBeVisible();
    await expect(button).not.toHaveAttribute("aria-busy");
    await button.click();
  }

  /** For a button that says it is disabled: a click still leads to what is missing. */
  async pressAnyway(button: Locator): Promise<void> {
    // eslint-disable-next-line playwright/no-force-option -- Playwright would wait until it is enabled.
    await button.click({ force: true });
  }

  /** Opens the menu of this name and takes one of its lines. */
  async menu(menu: string, item: string): Promise<void> {
    await this.press(menu).click();
    await this.page.getByRole("menuitem", { name: item, exact: true }).click();
  }

  /** Hands over a file as somebody does who presses the button for it. */
  async giveFile(
    button: Locator,
    file: { name: string; mimeType: string; buffer: Buffer },
  ): Promise<void> {
    const chooser = this.page.waitForEvent("filechooser");
    await button.click();
    await (await chooser).setFiles(file);
  }

  /** In the open profile. On a phone there is a button for the camera too. */
  async givePhoto(file: {
    name: string;
    mimeType: string;
    buffer: Buffer;
  }): Promise<void> {
    await this.dialog
      .getByLabel(/^(Add a|Change|Choose a) photo$/)
      .setInputFiles(file);
  }
  /** The photos of people in this part of the page, once they are loaded. */
  photos(scope: Page | Locator = this.page): Locator {
    return scope.locator('span > img[src^="blob:"]').filter({ visible: true });
  }

  /** Radio buttons and ticks are drawn by their label, so that is what a finger or a mouse hits. */
  async choose(
    name: string | RegExp,
    scope: Page | Locator = this.page,
    role: "radio" | "checkbox" = "radio",
  ): Promise<void> {
    const input = scope
      .getByRole(role, { name, exact: typeof name === "string" })
      .filter({ visible: true });
    // A finger that is faster than the sheet that slides in would press next to it.
    await input.waitFor({ state: "attached" });
    await settled(this.page);
    // A second click on a tick takes it away again.
    if (!(await input.isChecked())) await input.locator("..").click();
    await expect(input).toBeChecked();
  }

  // ------------------------------------------------------------------ groups

  async createGroup({ name, me, people = [] }: NewGroup): Promise<void> {
    const { dialog } = this;
    await dialog.getByLabel("Name of the group").fill(name);
    if (me) await dialog.getByLabel("Your name").fill(me);
    if (people.length > 0) {
      await dialog.getByLabel("Who is in?").fill(people.join(", "));
    }
    await dialog.getByRole("button", { name: "Create group" }).click();
    await expect(this.heading).toHaveText(name);
  }

  /** Starts without an account; `TRIAL` as storage does the same in no time. */
  async startGroup(group: NewGroup): Promise<void> {
    await this.open("groups/?create=1");
    await this.createGroup(group);
  }

  // ----------------------------------------------------------------- entries

  get newExpense(): Locator {
    return this.page
      .getByRole("navigation", { name: "FairBuddy" })
      .getByRole("link", { name: "New expense" });
  }
  get amount(): Locator {
    return this.page.getByRole("textbox", { name: "Amount", exact: true });
  }
  get title(): Locator {
    return this.page.getByRole("textbox", { name: "What was it?" });
  }
  /** The button that saves: it names the amount, or what is missing. While it saves, it says so. */
  get save(): Locator {
    return this.page.getByRole("button", {
      name: /^(Add .\d.*|Save|Enter an amount\.|One moment…)$/,
    });
  }

  /** With the keys of the number pad where there is one, else as text. */
  async typeAmount(text: string): Promise<void> {
    await expect(this.amount).toBeFocused();
    const pad = this.page.getByRole("group", { name: "Number pad" });
    if (!(await pad.isVisible())) return this.page.keyboard.type(text);
    for (const key of text) {
      const name = KEYS[key] ?? key;
      await pad.getByRole("button", { name, exact: true }).click();
    }
  }

  /** From the group: a new expense, paid by me and split equally unless something else was set. */
  async addExpense(amount: string, title: string): Promise<void> {
    await this.newExpense.click();
    await this.typeAmount(amount);
    await this.title.fill(title);
    await this.save.click();
    await expect(this.save).toBeHidden();
  }

  /** The row of an entry in the list of the group. */
  entry(title: string | RegExp): Locator {
    const { page } = this;
    if (!this.isPhone) {
      const link = page.getByRole("link", { name: title });
      return page.getByRole("table").getByRole("row").filter({ has: link });
    }
    return page
      .getByRole("main")
      .getByRole("listitem")
      .filter({ has: page.getByRole("link", { name: title }) });
  }

  async openEntry(title: string): Promise<void> {
    await this.entry(title).getByRole("link", { name: title }).first().click();
    await expect(this.details(title)).toBeVisible();
  }
  details(title: string): Locator {
    const heading = this.page.getByRole("heading", { name: title });
    return this.page.getByRole("article").filter({ has: heading });
  }

  /** What one person owes, or gets, in the open entry. */
  shareOf(title: string, person: string): Locator {
    return this.details(title)
      .getByRole("list")
      .first()
      .getByRole("listitem")
      .filter({ hasText: person });
  }

  /** Where the split is chosen: a sheet on a phone, a part of the panel on a desktop. */
  async openSplit(): Promise<Locator> {
    const { page } = this;
    if (!this.isPhone) return page.getByRole("region", { name: "Split" });
    await this.press(/^Split (Equally|By )/).click();
    return this.dialog;
  }
  async closeSplit(): Promise<void> {
    if (!this.isPhone) return;
    await this.dialog.getByRole("button", { name: "Done" }).click();
    await expect(this.dialog).toBeHidden();
  }

  // ---------------------------------------------------------------- payments

  /** The two parts of a group that are one tap apart on a phone and side by side on a desktop. */
  async showBalances(): Promise<Locator> {
    const { page } = this;
    if (this.isPhone) await this.choose("Balances");
    return page.getByRole("region", { name: "Balances" });
  }
}
