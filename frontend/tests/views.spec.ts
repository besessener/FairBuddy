import { readFile } from "node:fs/promises";

import type { Entry } from "../app/lib/client";
import { categories as categoryNames } from "../app/lib/i18n/messages";
import { insights } from "../app/lib/insights";
import { filterEntries, totals } from "../app/lib/find";
import {
  demo,
  DEMO_FLAT,
  entries,
  entryCalled,
  groupPath,
  lisbon,
  memberCalled,
  money,
  myPayment,
  nameOf,
} from "./support/demo";
import type { App } from "./support/app";
import { newGroup, newPerson } from "./support/people";
import { expect, test, TRIAL } from "./support/test";

const SETTINGS = "settings/?demo=1";

function resultOf(found: Entry[]): string {
  const { spent, share } = totals(found, lisbon.me);
  return `${found.length} entries, ${money(spent)}, your share ${money(share)}`;
}

// ------------------------------------------------------------------- the group

test("search finds a word in a title without its accents", async ({
  app,
  page,
}) => {
  await app.open(demo());
  if (app.isPhone) await app.press("Search").click();
  await page.getByRole("searchbox", { name: /^Search/ }).fill("pasteis");
  await expect(app.entry("Pastéis de nata")).toBeVisible();
  await expect(app.entry("Souvenirs")).toBeHidden();

  await page.getByRole("searchbox", { name: /^Search/ }).fill("zzzz");
  await expect(page.getByText("Nothing matches").first()).toBeVisible();
});

test("a filter counts what it finds and stays in the address", async ({
  app,
  page,
}) => {
  const found = filterEntries(
    entries,
    { cat: ["transport"] },
    lisbon,
    () => "",
  );
  await app.open(demo());
  if (app.isPhone) {
    await app.press("Search").click();
    await app.press("Filter").click();
    await app.choose("Transport", app.dialog, "checkbox");
    await app.press(`Show ${found.length} entries`).click();
  } else {
    await app.press("Category").click();
    const choice = page.getByRole("dialog", { name: "Category" });
    await choice.getByRole("checkbox", { name: "Transport" }).click();
    await page.keyboard.press("Escape");
  }
  await expect(page.getByText(resultOf(found))).toBeVisible();
  for (const { title } of found) await expect(app.entry(title)).toBeVisible();
  await expect(app.entry("Souvenirs")).toBeHidden();

  await expect(page).toHaveURL(/cat=transport/);
  await page.reload();
  await expect(page.getByText(resultOf(found))).toBeVisible();

  if (!app.isPhone) return;
  await app.press("Remove filter: Transport").click();
  await expect(app.entry("Souvenirs")).toBeVisible();
  await expect(page).not.toHaveURL(/cat=/);
});

test("every view of a group has a title of its own", async ({ app, page }) => {
  for (const [url, title] of [
    [{}, "Weekend in Lisbon"],
    [{ view: "insights" }, "Insights · Weekend in Lisbon"],
    [{ new: true }, "New expense · Weekend in Lisbon"],
    [{ e: entryCalled("Souvenirs").id }, "Souvenirs · Weekend in Lisbon"],
  ] as const) {
    await app.open(demo(url));
    await expect(page).toHaveTitle(`${title} · FairBuddy`);
  }
});

test("activity tells who did what and leads to the entry", async ({
  app,
  page,
}) => {
  await app.open(demo({ view: "activity" }));
  const feed = page.getByRole("main");
  await expect(feed).toContainText("Ben paid you");
  await feed
    .getByRole("link", { name: "Mia added Dinner at the harbour" })
    .click();
  await expect(app.details("Dinner at the harbour")).toBeVisible();
});

test("insights show the numbers of the group, as bars and as a table", async ({
  app,
  page,
}) => {
  const all = insights(entries, lisbon, {});
  await app.open(demo({ view: "insights" }));
  const main = page.getByRole("main");
  for (const amount of [all.spent, all.share, all.paid, all.perDay]) {
    await expect(
      main.getByRole("definition").getByText(money(amount), { exact: true }),
    ).toBeVisible();
  }

  const figure = main.getByRole("figure", { name: "By category" });
  for (const { category, total } of all.categories) {
    const name = categoryNames.en[category];
    await expect(
      figure.getByRole("link", { name: `${name} ${money(total)}` }),
    ).toBeVisible();
  }
  await figure.getByRole("button", { name: "Show as table" }).click();
  await expect(figure.getByRole("row")).toHaveCount(all.categories.length + 1);

  const [most] = all.people;
  await expect(main).toContainText(
    `${nameOf(most!.member)} paid most so far, ${money(most!.paid)}.`,
  );
});

test("the period of the insights can be changed", async ({ app, page }) => {
  await app.open(demo({ view: "insights" }));
  await app.choose("Last month");
  await expect(
    page.getByText("Nothing was spent in this time.").first(),
  ).toBeVisible();
  await app.choose("This month");
  const june = insights(entries, lisbon, { from: "2026-06-01" });
  await expect(page.getByRole("main")).toContainText(money(june.spent));
});

test("what somebody owes is taken apart entry by entry", async ({
  app,
  page,
}) => {
  await app.open(demo());
  const balances = await app.showBalances();
  await balances.getByRole("button", { name: /^Mia/ }).click();
  const heading = page.getByRole("heading", { name: "What it is made of" });
  await expect(heading).toBeVisible();
  await expect(
    page
      .getByRole("definition")
      .getByText(money(memberCalled("Mia").balance), { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("link", { name: /^Flights.*paid/ })
    .filter({ visible: true })
    .click();
  await expect(app.details("Flights")).toBeVisible();
});

test("an entry that repeats can be resumed, changed and stopped", async ({
  app,
  page,
}) => {
  await app.open(demo({ g: DEMO_FLAT, view: "recurring" }));
  const rent = page.getByRole("listitem").filter({ hasText: "Rent" });
  await expect(rent).toContainText("Paused");
  await app.menu("Options for Rent", "Resume");
  await expect(rent).toContainText("Next: Jul 1");

  await app.menu("Options for Rent", "Change");
  await app.choose("Weekly", app.dialog);
  await app.press("Save", app.dialog).click();
  await expect(rent).toContainText("Every week on Wednesday");

  await app.menu("Options for Rent", "Delete");
  await expect(app.message).toContainText("Rent no longer repeats.");
  await expect(rent).toBeHidden();
});

test("an expense can repeat every month from the start", async ({
  app,
  page,
}) => {
  await app.open(demo({ new: true }));
  await app.typeAmount("80");
  await app.title.fill("Cleaning");
  if (app.isPhone) {
    await app.press("Repeat").click();
    await app.choose("Monthly", app.dialog);
    await expect(app.dialog).toContainText("Next: July 15, 2026");
    await app.press("Done", app.dialog).click();
  } else {
    await app.choose("Monthly", page.getByRole("group", { name: "Repeat" }));
  }
  await app.save.click();
  await expect(app.message).toContainText("Added.");
  await app.goToView("Repeating");
  await expect(
    page.getByRole("listitem").filter({ hasText: "Cleaning" }),
  ).toContainText("Every month on the 15th");
});

// ----------------------------------------------------------- settings of a group

test("name, picture and split of a group change for the whole app", async ({
  app,
  page,
}) => {
  await app.open(demo({ view: "settings" }));
  const name = page.getByRole("textbox", { name: "Name of the group" });
  await name.fill("");
  await name.press("Enter");
  await expect(name).toHaveAccessibleDescription(/Give the group a name\./);
  await name.fill("Lisbon again");
  await name.press("Enter");

  await app.press("Change emoji, colour and photo").click();
  await app.choose("Sky", app.dialog);
  await app.press("Save", app.dialog).click();
  await expect(app.dialog).toBeHidden();

  await app.press("Usual split").click();
  await app.choose("Percent", app.dialog);
  for (const [person, percent] of [
    ["Ada", "40"],
    ["Ben", "20"],
    ["Mia", "20"],
    ["Jonas", "20"],
  ] as const) {
    await app.dialog
      .getByRole("textbox", { name: `Percent for ${person}` })
      .fill(percent);
  }
  await app.press("Save", app.dialog).click();
  await expect(app.press("Usual split")).toHaveAccessibleDescription(
    /^By percent /,
  );

  await app.goToGroup("Lisbon again");
  await app.addExpense("10", "Coffee");
  await expect(app.entry("Coffee")).toContainText(`you lent ${money(600)}`);
});

test("people can be added, renamed and removed", async ({ app, page }) => {
  await app.open(demo({ view: "settings" }));
  const people = page.getByRole("region", { name: "People" });
  await people.getByRole("button", { name: "Add", exact: true }).click();
  await app.dialog.getByLabel("Who is in?").fill("Lea");
  await app.press("Add people", app.dialog).click();
  await expect(people).toContainText("Lea");

  await app.menu("What to do with Lea", "Rename");
  await app.dialog.getByRole("textbox", { name: "Name" }).fill("Leonie");
  await app.press("Save", app.dialog).click();
  await expect(people).toContainText("Leonie");

  await app.menu("What to do with Leonie", "Remove");
  await expect(app.message).toContainText("Leonie removed");
  await expect(people.getByText("Leonie", { exact: true })).toBeHidden();
});

test("somebody without an account and with open money cannot be removed", async ({
  app,
}) => {
  await app.open(demo({ view: "settings" }));
  await app.menu("What to do with Jonas", "Remove");
  await expect(app.dialog).toContainText("Settle up with Jonas first.");
});

test("a group can be archived and brought back", async ({ app, page }) => {
  await app.open(demo({ view: "settings" }));
  await page.getByRole("switch", { name: /^Archive/ }).click();
  await expect(page.getByRole("switch", { name: /^Archive/ })).toBeChecked();
  await app.go("Groups");
  const row = page
    .getByRole("main")
    .getByRole("link", { name: /^Weekend in Lisbon/ });
  await expect(row).toBeHidden();
  await page.getByText("Archived (1)").first().click();
  await expect(row).toBeVisible();
});

test("a deleted group can be restored in the settings", async ({ app }) => {
  await app.open(demo({ view: "settings" }));
  await app.press("Delete group").click();
  await expect(app.dialog).toContainText(
    `${entries.length} entries go with it`,
  );
  await app.press("Delete group", app.dialog).click();
  await expect(app.heading).toHaveText(app.isPhone ? "Your groups" : "Groups");

  await app.go("Settings");
  await app.press("Restore: Weekend in Lisbon").click();
  await expect(app.message).toContainText("Weekend in Lisbon is back.");
  await app.goToGroup("Weekend in Lisbon");
  await expect(app.entry("Souvenirs")).toBeVisible();
});

test("the export is a table that a spreadsheet can read", async ({
  app,
  page,
}) => {
  await app.open(demo({ view: "settings" }));
  const download = page.waitForEvent("download");
  await app.press("Table for a spreadsheet (CSV)").click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/Lisbon.*\.csv$/i);
  const text = await readFile(await file.path(), "utf8");
  for (const { title } of entries) if (title) expect(text).toContain(title);
  expect(text.trim().split("\n")).toHaveLength(entries.length + 1);
});

// --------------------------------------------------------------------- friends

test("a friend shows what is open and where, and can be hidden", async ({
  app,
  page,
}) => {
  await app.open("friends/?demo=1");
  const mia = page.getByRole("main").getByRole("link", { name: /^Mia/ });
  await mia.click();
  const settle = page.getByRole("link", {
    name: "Settle up in Weekend in Lisbon",
  });
  await expect(page.getByRole("main")).toContainText(
    `you owe ${money(myPayment.amount)}`,
  );
  await expect(settle).toBeVisible();

  await app.press("Hide from friends").click();
  await expect(mia).toBeHidden();
  await app.go("Settings");
  await app.press("Show again: Mia").click();
  await app.go("Friends");
  await expect(mia).toBeVisible();
});

test("a friend can be added to another group", async ({ app, page }) => {
  await app.open("friends/?demo=1");
  await app.press("Add friend").click();
  await app.dialog.getByRole("button", { name: "Flat 12" }).click();
  await app.press("Add Mia", app.dialog).click();
  await app.press("Add 1 person", app.dialog).click();
  await expect(app.dialog).toBeHidden();
  await app.goToGroup("Flat 12");
  await app.goToView("Settings");
  await expect(page.getByRole("region", { name: "People" })).toContainText(
    "Mia",
  );
});

// -------------------------------------------------------------------- settings

test("theme, accent and language stay after a reload", async ({
  app,
  page,
}) => {
  const root = page.locator("html");
  await app.open(SETTINGS);
  await app.choose("Dark");
  await app.choose("Lilac");
  await app.choose("Deutsch");
  const check = async () => {
    await expect(app.heading).toHaveText("Einstellungen");
    await expect(root).toHaveAttribute("lang", "de");
    await expect(root).toHaveAttribute("data-theme", "dark");
    await expect(root).toHaveAttribute("data-accent", "lilac");
  };
  await check();
  await page.reload();
  await check();
});

async function repeatMonthly(app: App): Promise<void> {
  if (app.isPhone) await app.press("Repeat").click();
  await app.choose(
    "Monthly",
    app.isPhone ? app.dialog : app.page.getByRole("group", { name: "Repeat" }),
  );
  if (app.isPhone) await app.press("Done", app.dialog).click();
}

test("Undo takes back all that a repeating expense has made, and says when it could not", async ({
  device,
  viewport,
  watch,
}) => {
  watch.allow(/ERR_INTERNET_DISCONNECTED/);
  const ada = await newPerson("Ada");
  const { id } = await newGroup(ada, "Flat", ["Ben"]);
  const app = await device({ storageState: ada.signedIn, viewport });
  await app.open(groupPath({ g: id, new: true }));
  await app.typeAmount("800");
  await app.title.fill("Rent");
  await repeatMonthly(app);
  if (app.isPhone) await app.press("Date Today").click();
  const past = new Date();
  past.setUTCDate(past.getUTCDate() - 80);
  await app.page
    .getByRole("textbox", { name: app.isPhone ? "Another day" : "Date" })
    .fill(past.toISOString().slice(0, 10));
  if (app.isPhone) await app.press("Done", app.dialog).click();
  await app.save.click();
  await expect(app.entry("Rent")).toHaveCount(3);

  await app.page.context().setOffline(true);
  await app.press("Undo").click();
  await expect(app.message).toContainText("Needs a connection");
  await expect(app.entry("Rent")).toHaveCount(3);
  await app.page.context().setOffline(false);
  await app.press("Undo").click();
  await expect(app.entry("Rent")).toHaveCount(0);
  await expect
    .poll(async () => (await ada.api.listEntries(id, {})).items)
    .toEqual([]);
  expect(await ada.api.listRules(id)).toEqual([]);
});

test.describe("without an account", () => {
  test.use({ storageState: TRIAL });

  test("an expense that repeats from now on is not one that its rule has made", async ({
    app,
  }) => {
    await app.startGroup({ name: "Flat", me: "Robin", people: ["Kim"] });
    await app.addExpense("80", "Cleaning");
    await app.openEntry("Cleaning");
    await app.press("Edit").first().click();
    await repeatMonthly(app);
    await app.save.click();
    await expect(app.save).toBeHidden();
    await app.goToView("Repeating");
    await app.menu("Options for Cleaning", "Change");
    // There is no expense yet that asks about "This and all future".
    await expect(app.dialog).toContainText("delete this and turn on Repeat");
  });

  test("the latest of its expenses changes the amount of what repeats", async ({
    app,
    page,
  }) => {
    await app.startGroup({ name: "Flat", me: "Robin", people: ["Kim"] });
    await app.newExpense.click();
    await app.typeAmount("80");
    await app.title.fill("Cleaning");
    await repeatMonthly(app);
    await app.save.click();
    await expect(app.save).toBeHidden();

    await app.openEntry("Cleaning");
    await app.press("Edit").first().click();
    await app.amount.fill("95");
    await app.save.click();
    await app.press("This and all future").click();
    await expect(app.save).toBeHidden();
    await app.goToView("Repeating");
    await expect(
      page.getByRole("listitem").filter({ hasText: "Cleaning" }),
    ).toContainText(money(9500, "USD"));
  });

  test("a backup can be saved, everything deleted, and the backup restored", async ({
    app,
    page,
  }) => {
    await app.startGroup({ name: "Oslo", me: "Robin", people: ["Kim"] });
    await app.addExpense("30", "Ferry");
    await app.open("settings/");
    const download = page.waitForEvent("download");
    await app.press("Download: Backup").click();
    const backup = await readFile(await (await download).path());

    await app.press("Delete everything on this device").click();
    await app.dialog.getByText("I understand").click();
    await app.press(/^Delete/, app.dialog).click();
    await expect(app.press("Try it without an account")).toBeVisible();

    await app.press("Try it without an account").click();
    await expect(app.press("Something else")).toBeVisible();
    await app.open("settings/");
    const choose = app.press("Restore a backup");
    await app.giveFile(choose, {
      name: "holiday.json",
      mimeType: "application/json",
      buffer: Buffer.from("{}"),
    });
    await expect(
      page.getByText("This file is not a FairBuddy backup."),
    ).toBeVisible();
    await app.giveFile(choose, {
      name: "backup.json",
      mimeType: "application/json",
      buffer: backup,
    });
    await app.press("Restore 1 group", app.dialog).click();
    await expect(page.getByText("1 group restored").first()).toBeVisible();

    await app.open("groups/");
    await page
      .getByRole("main")
      .getByRole("link", { name: /^Oslo/ })
      .first()
      .click();
    await expect(app.entry("Ferry")).toContainText(money(1500, "USD"));
  });
});
