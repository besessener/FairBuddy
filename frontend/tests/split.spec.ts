import type { Locator } from "@playwright/test";

import type { App } from "./support/app";
import { demo, money } from "./support/demo";
import { expect, test } from "./support/test";

const TITLE = "Ferry to Cacilhas";

/** Saves the entry, opens it and compares what everybody owes. */
async function expectShares(app: App, shares: Record<string, number>) {
  await app.title.fill(TITLE);
  await app.save.click();
  await app.openEntry(TITLE);
  for (const [person, share] of Object.entries(shares)) {
    await expect(app.shareOf(TITLE, person)).toContainText(money(share));
  }
}

async function editorWith(app: App, amount: string): Promise<Locator> {
  await app.open(demo({ new: true }));
  await app.typeAmount(amount);
  return app.openSplit();
}

async function step(split: Locator, label: string, times: number) {
  const stepper = split.getByRole("group", { name: label });
  const name = times > 0 ? "More" : "Less";
  for (let i = 0; i < Math.abs(times); i++) {
    await stepper.getByRole("button", { name }).click();
  }
}

test("equally, among those who are ticked", async ({ app }) => {
  const split = await editorWith(app, "30");
  await split.getByRole("button", { name: "Select none" }).click();
  await expect(split).toContainText("Pick at least one person.");
  await split.getByRole("checkbox", { name: "You" }).check();
  await split.getByRole("checkbox", { name: "Mia" }).check();
  await expect(split).toContainText(`${money(1500)} each`);
  await app.closeSplit();
  await expectShares(app, { You: 1500, Mia: 1500 });
  await expect(app.shareOf(TITLE, "Ben")).toBeHidden();
});

test("a cent that cannot be divided has a name", async ({ app }) => {
  const split = await editorWith(app, "0.01");
  const note = split.getByText(/^One cent more this time: .+\.$/);
  await expect(note).toBeVisible();
  const [, name = ""] = /time: (.+)\./.exec(await note.innerText()) ?? [];
  await app.closeSplit();
  const person = name === "you" ? "You" : name;
  await expectShares(app, { [person]: 1 });
});

test("by shares, for couples and children", async ({ app }) => {
  const split = await editorWith(app, "50");
  await app.choose("Shares", split);
  await step(split, "Shares for You", 1);
  await step(split, "Shares for Jonas", 1);
  await step(split, "Shares for Ben", -1);
  await app.closeSplit();
  await expectShares(app, { You: 2000, Mia: 1000, Jonas: 2000 });
});

test("by amounts: what is left goes to the others", async ({ app, page }) => {
  const split = await editorWith(app, "50");
  await app.choose("Amounts", split);
  await split.getByRole("textbox", { name: "Amount for Ben" }).fill("20");
  await expect(split).toContainText("Adds up");
  await app.closeSplit();
  await expectShares(app, { You: 1000, Ben: 2000, Mia: 1000, Jonas: 1000 });
  await expect(page.getByText("By amounts")).toBeHidden();
});

test("amounts that do not add up are not saved, and one tap helps", async ({
  app,
}) => {
  const split = await editorWith(app, "50");
  await app.choose("Amounts", split);
  for (const name of ["You", "Ben", "Mia", "Jonas"]) {
    await split
      .getByRole("textbox", { name: `Amount for ${name}` })
      .fill(name === "Ben" ? "20" : "8");
  }
  await expect(split).toContainText(`${money(600)} left`);

  if (app.isPhone) await split.getByRole("button", { name: "Done" }).click();
  // It says that it is disabled, but a click still leads to what is missing.
  else await app.press(`${money(600)} left`).click({ force: true });
  await expect(split).toBeVisible();
  await expect(
    split.getByRole("textbox", { name: "Amount for You" }),
  ).toBeFocused();

  await split.getByRole("button", { name: "Split the rest equally" }).click();
  await expect(split).toContainText("Adds up");
  await app.closeSplit();
  await expectShares(app, { You: 950, Ben: 2150, Mia: 950, Jonas: 950 });
});

test("by percent, with two decimals", async ({ app }) => {
  const split = await editorWith(app, "200");
  await app.choose("Percent", split);
  await split.getByRole("textbox", { name: "Percent for Mia" }).fill("12.5");
  await split.getByRole("textbox", { name: "Percent for You" }).fill("37.5");
  await app.closeSplit();
  await expectShares(app, { You: 7500, Ben: 5000, Mia: 2500, Jonas: 5000 });
});

test("by items: who had what, with a tip in proportion", async ({
  app,
  page,
}) => {
  const split = await editorWith(app, "44");
  await app.choose(
    /^Items$/,
    split.getByRole("group", { name: "How to split" }),
  );
  // Enter goes from field to field and adds the next item.
  await split
    .getByRole("textbox", { name: "Item 1", exact: true })
    .fill("Soup");
  await page.keyboard.press("Enter");
  await page.keyboard.type("10");
  await page.keyboard.press("Enter");
  await expect(
    split.getByRole("textbox", { name: "Item 2", exact: true }),
  ).toBeFocused();
  await page.keyboard.type("Wine");
  await page.keyboard.press("Enter");
  await page.keyboard.type("30");

  await app.choose("Who had what", split);
  await app.choose("Mia", split);
  await split.getByRole("button", { name: /^Soup/ }).click();
  await app.choose("Ben", split);
  await split.getByRole("button", { name: /^Wine/ }).click();
  await app.choose("Mia", split);
  await split.getByRole("button", { name: /^Wine/ }).click();
  await split.getByRole("button", { name: /^Wine/ }).click();
  await step(
    split.getByRole("group", { name: "Shares of Wine" }),
    "Ben had",
    1,
  );
  await expect(split).toContainText("Tip, tax, fees");
  await app.closeSplit();

  // Mia: soup 10 and a third of the wine, Ben: two thirds; each with a tenth on top.
  await expectShares(app, { Ben: 2200, Mia: 2200 });
  const details = app.details(TITLE);
  await expect(details).toContainText("Ben × 2, Mia");
  await expect(details.getByText("Tip, tax, fees")).toBeVisible();
});

test("the text of a receipt becomes items and the total", async ({ app }) => {
  await app.open(demo({ new: true }));
  const split = await app.openSplit();
  await app.choose(
    /^Items$/,
    split.getByRole("group", { name: "How to split" }),
  );
  await split.getByRole("button", { name: "Paste a receipt" }).click();
  const receipt = split.getByRole("textbox", { name: "Text of the receipt" });
  await receipt.fill("Thank you");
  await split.getByRole("button", { name: "Add the items" }).click();
  await expect(receipt).toHaveAccessibleDescription(
    /There are no lines with a price/,
  );
  await receipt.fill("2 x Cola 7,00\nPizza 11,50");
  await split.getByRole("button", { name: "Add the items" }).click();
  await expect(
    split.getByRole("textbox", { name: "Price of item 2" }),
  ).toHaveValue(/^11[.,]50?$/);
  await app.closeSplit();
  await app.title.fill(TITLE);
  await app.save.click();
  await expect(app.entry(TITLE)).toContainText(money(1850));
});

test("another way to split starts with the present result", async ({ app }) => {
  const split = await editorWith(app, "60");
  await split.getByRole("checkbox", { name: "Jonas" }).uncheck();
  await app.choose("Amounts", split);
  const field = (name: string) =>
    split.getByRole("textbox", { name: `Amount for ${name}` });
  await field("You").fill("40");
  await app.choose("Percent", split);
  await app.closeSplit();
  await expectShares(app, { You: 4000, Ben: 1000, Mia: 1000 });
});

test("one tap is enough to change the way while a number is selected", async ({
  app,
}) => {
  const split = await editorWith(app, "60");
  await app.choose("Amounts", split);
  const field = split.getByRole("textbox", { name: "Amount for You" });
  await field.fill("40");
  await field.selectText();
  await app.choose("Percent", split);
  await expect(
    split.getByRole("textbox", { name: "Percent for You" }),
  ).toBeVisible();
});

test("several people can have paid", async ({ app, page }) => {
  await app.open(demo({ new: true }));
  await app.typeAmount("60");
  if (app.isPhone) {
    await app.press("Paid by You").click();
    await app.press("Several people paid").click();
  } else {
    await page
      .getByRole("combobox", { name: "Paid by" })
      .selectOption("Several people paid");
  }
  await page.getByRole("textbox", { name: "Paid by Mia" }).fill("25");
  if (app.isPhone) await app.closeSplit();
  await app.title.fill(TITLE);
  await app.save.click();
  // I paid the other 35 and owe 15 of it.
  await expect(app.entry(TITLE)).toContainText(`you lent ${money(2000)}`);
});

test("a split can become the usual one of the group", async ({ app }) => {
  let split = await editorWith(app, "50");
  await app.choose("Shares", split);
  await step(split, "Shares for You", 1);
  await split
    .getByRole("checkbox", { name: "Use this split for new expenses here" })
    .check();
  await app.closeSplit();
  await expectShares(app, { You: 2000, Ben: 1000, Mia: 1000, Jonas: 1000 });

  await app.newExpense.click();
  split = await app.openSplit();
  await expect(split.getByRole("radio", { name: "Shares" })).toBeChecked();
});
