import type { Locator } from "@playwright/test";

import { demo, DEMO_FLAT, entryCalled, lisbon, money } from "./support/demo";
import { expect, test, TRIAL } from "./support/test";

/** Taps on buttons and links, as somebody would count them. Typing does not count. */
function counted() {
  const taps: string[] = [];
  const tap = async (target: Locator) => {
    taps.push(await target.evaluate((element) => element.textContent));
    await target.click();
  };
  return { taps, tap };
}

test("from the landing page to the first expense in five taps, without a request to the API", async ({
  app,
  page,
}) => {
  const asked: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes(":4174")) asked.push(request.url());
  });
  const { taps, tap } = counted();
  await page.goto("./");

  await tap(app.press("Try it without an account"));
  await tap(app.press("Something else"));
  await app.dialog.getByLabel("Name of the group").fill("Oslo");
  await app.dialog.getByLabel("Your name").fill("Robin");
  await app.dialog.getByLabel("Who is in?").fill("Mia, Tom");
  await tap(app.press("Create group"));
  await expect(app.heading).toHaveText("Oslo");
  await tap(app.newExpense);
  await app.typeAmount("30");
  await app.title.fill("Ferry");
  await tap(app.save);

  await expect(app.entry("Ferry")).toContainText(money(2000, "USD"));
  await expect(app.message).toContainText(
    `You get back ${money(2000, "USD")}.`,
  );
  expect(taps).toHaveLength(5);
  expect(asked).toEqual([]);
});

for (const [from, path] of [
  ["home", "groups/?demo=1"],
  ["a group", demo()],
] as const) {
  test(`a new expense from ${from} takes two taps`, async ({ app, page }) => {
    const { taps, tap } = counted();
    await app.open(path);

    await tap(app.newExpense);
    await app.typeAmount("48.60");
    await app.title.fill("Pizza");
    await tap(app.save);

    // My share stays with me, the rest comes back.
    await expect(app.message).toContainText(`You get back ${money(3645)}.`);
    await expect(app.entry("Pizza")).toContainText(money(4860));
    expect(taps).toHaveLength(2);
    await expect(page).toHaveURL(new RegExp(`g=${lisbon.id}`));
  });
}

test("the shortcut of the installed app opens the editor", async ({ app }) => {
  await app.open("groups/?new=1&demo=1");
  await app.typeAmount("5");
  await app.save.click();
  await expect(app.message).toContainText("Added.");
});

test("another payer costs two taps more, and one on a desktop", async ({
  app,
  page,
}) => {
  const { taps, tap } = counted();
  await app.open(demo());

  await tap(app.newExpense);
  await app.typeAmount("40");
  if (app.isPhone) {
    await tap(app.press("Paid by You"));
    await tap(app.dialog.getByText("Mia", { exact: true }));
    await expect(app.dialog).toBeHidden();
  } else {
    await page.getByRole("combobox", { name: "Paid by" }).selectOption("Mia");
    taps.push("Mia");
  }
  await tap(app.save);

  await expect(app.message).toContainText(`Your share is ${money(1000)}.`);
  expect(taps).toHaveLength(app.isPhone ? 4 : 3);
});

test("leaving one person out costs one tap more", async ({ app, page }) => {
  const { taps, tap } = counted();
  await app.open(demo());

  await tap(app.newExpense);
  await app.typeAmount("30");
  const people = page.getByRole("group", { name: "Who takes part" });
  await tap(people.getByText("Jonas", { exact: true }));
  await tap(app.save);

  await expect(app.message).toContainText(`You get back ${money(2000)}.`);
  expect(taps).toHaveLength(3);
});

test("a suggestion costs one tap more and sets the title and the category", async ({
  app,
  page,
}) => {
  const { taps, tap } = counted();
  await app.open(demo());

  await tap(app.newExpense);
  await app.typeAmount("12");
  // Beside the number pad, a low screen has no room for them until somebody goes to the title.
  const isLow = app.isPhone && page.viewportSize()!.height < 740;
  if (isLow) await tap(app.title);
  const suggestions = page.getByRole("group", { name: "Suggestions" });
  await tap(suggestions.getByRole("button", { name: "Castle tickets" }));
  await expect(app.title).toHaveValue("Castle tickets");
  if (app.isPhone)
    await expect(app.press("Category: Activities")).toBeVisible();
  else
    await expect(page.getByRole("combobox", { name: "Category" })).toHaveValue(
      "activities",
    );
  await tap(app.save);

  await expect(app.entry("Castle tickets")).toHaveCount(2);
  expect(taps).toHaveLength(isLow ? 4 : 3);
});

test("the amount can be a calculation", async ({ app }) => {
  await app.open(demo({ new: true }));
  await app.typeAmount("12.50+4*3");
  await app.title.fill("Drinks");
  await app.save.click();
  await expect(app.entry("Drinks")).toContainText(money(2450));
});

test("an expense can be opened, changed, deleted and brought back", async ({
  app,
  page,
}) => {
  const { title, amount } = entryCalled("Castle tickets");
  await app.open(demo());
  await app.openEntry(title);
  await expect(app.details(title)).toContainText(money(amount));

  await app.press("Edit").click();
  await expect(app.amount).toHaveValue("60.00");
  await app.amount.fill("64");
  await app.save.click();
  await expect(app.message).toContainText("Saved.");
  await expect(app.entry(title)).toContainText(money(6400));

  await app.openEntry(title);
  await app.press("More options").click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await expect(app.entry(title)).toBeHidden();
  await app.message.getByRole("button", { name: "Undo" }).click();
  await expect(app.entry(title)).toContainText(money(6400));
});

test("a draft waits for whoever closes the editor", async ({ app, page }) => {
  await app.open(demo());
  await app.newExpense.click();
  await app.typeAmount("48.60");
  await app.title.fill("Pizza");
  await app.press(app.isPhone ? "Back" : "Close").click();
  await expect(app.amount).toBeHidden();

  await app.newExpense.click();
  const offer = page.getByRole("group", { name: "Draft from before" });
  await expect(offer).toContainText(`Continue with ${money(4860)}?`);
  await offer.getByRole("button", { name: "Continue" }).click();
  await expect(app.title).toHaveValue("Pizza");
  await app.save.click();
  await expect(app.entry("Pizza")).toBeVisible();
});

test("an empty amount is asked for, and the field has the focus", async ({
  app,
}) => {
  await app.open(demo({ new: true }));
  await app.pressAnyway(app.save);
  await expect(app.amount).toHaveAccessibleDescription(
    "Enter an amount first.",
  );
  await expect(app.amount).toBeFocused();
});

test("a foreign amount is converted with the rate of its day", async ({
  app,
  page,
}) => {
  await app.open(demo({ new: true }));
  await app.typeAmount("50");
  await app.press(/^Currency: /).click();
  await app.dialog.getByRole("searchbox").fill("dollar");
  await app.dialog.getByText("US Dollar").first().click();
  await app.title.fill("Museum shop");
  await expect(
    page.getByText(`$50.00 = ${money(4000)}, rate of`),
  ).toBeVisible();
  await app.save.click();
  await expect(app.entry("Museum shop")).toContainText("$50.00");
  await expect(app.message).toContainText(`You get back ${money(3000)}.`);
});

test("money back reduces what everybody owes", async ({ app, page }) => {
  await app.open(demo({ new: true }));
  await app.typeAmount("40");
  if (app.isPhone) await app.press("Money back").click();
  else await page.getByRole("checkbox", { name: /^Money back/ }).check();
  await page.getByRole("textbox", { name: "What came back?" }).fill("Deposit");
  await app.save.click();
  await expect(app.entry("Deposit").first()).toContainText(
    `for the others ${money(3000)}`,
  );
});

test("all my groups are settled in the second example group", async ({
  app,
}) => {
  await app.open(demo({ g: DEMO_FLAT }));
  const balances = await app.showBalances();
  await expect(balances).toContainText("settled up");
});

test.describe("without an account", () => {
  test.use({ storageState: TRIAL });

  test("groups and entries are still there after a reload", async ({
    app,
    page,
  }) => {
    await app.startGroup({ name: "Flat", me: "Robin", people: ["Kim"] });
    await app.addExpense("20", "Bulbs");
    await expect(app.entry("Bulbs")).toContainText(money(1000, "USD"));
    await page.reload();
    await expect(app.entry("Bulbs")).toContainText(money(1000, "USD"));
    await expect(app.status).toContainText("Only on this device");
  });

  test("an entry is kept when the page reloads in the moment it appears", async ({
    app,
    page,
    watch,
  }) => {
    // Firefox reports the font that the reload interrupts: this status is NS_BINDING_ABORTED.
    watch.allow(
      /downloadable font: download failed \(font-family: "signs" .*\): status=2152398850 /,
    );
    await app.startGroup({ name: "Flat", me: "Robin", people: ["Kim"] });
    const titles = ["Bulbs", "Paint", "Brushes"];
    for (const title of titles) {
      await app.newExpense.click();
      await app.typeAmount("20");
      await app.title.fill(title);
      // Before the browser database can have it. "Leave site?" would stop the reload, and the test.
      await page.evaluate((title) => {
        new MutationObserver((_, observer) => {
          const rows = [...document.querySelectorAll("[data-entry]")];
          // Behind the editor the list is there already, but hidden.
          const row = rows.find((row) => row.textContent.includes(title));
          if (!row?.checkVisibility()) return;
          observer.disconnect();
          location.reload();
        }).observe(document.body, {
          attributes: true,
          childList: true,
          subtree: true,
        });
      }, title);
      const reloaded = page.waitForEvent("load");
      await app.save.click({ noWaitAfter: true });
      await reloaded;
      await expect(app.entry(title)).toContainText(money(1000, "USD"));
    }
    for (const title of titles) await expect(app.entry(title)).toHaveCount(1);
  });
});
