import type { Page } from "@playwright/test";

import { demo, DEMO_FLAT, money, myPayment } from "./support/demo";
import { DESKTOP, expect, PHONE, test, TRIAL } from "./support/test";

test.use({ viewport: DESKTOP });

const focused = (page: Page) => page.locator(":focus");

/** Goes on with Tab until something with this name has the focus. */
async function tabTo(page: Page, name: string | RegExp): Promise<void> {
  const target = page
    .getByRole("button", { name })
    .or(page.getByRole("link", { name }))
    .or(page.getByRole("textbox", { name }));
  await expect(async () => {
    await page.keyboard.press("Tab");
    await expect(target.and(focused(page)).first()).toBeVisible({ timeout: 1 });
  }).toPass({ intervals: [0] });
}

test("the first stop leads past the navigation", async ({ app, page }) => {
  await app.open(demo());
  await page.keyboard.press("Tab");
  await expect(focused(page)).toHaveAccessibleName("Skip to content");
  await expect(focused(page)).toBeInViewport();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();
});

test("an expense from N to Enter without touching the mouse", async ({
  app,
  page,
}) => {
  await app.open(demo());
  await app.entry("Souvenirs").waitFor();
  await page.keyboard.press("n");
  await expect(app.amount).toBeFocused();
  await page.keyboard.type("48.60");
  await page.keyboard.press("Enter");
  await expect(app.title).toBeFocused();
  await page.keyboard.type("Pizza");
  await page.keyboard.press("Enter");
  await expect(app.entry("Pizza")).toContainText(money(4860));
  await expect(focused(page)).toHaveAccessibleName(/Pizza/);

  // Outside of a field Ctrl+Z takes back what the message offers to undo.
  await page.keyboard.press("Control+z");
  await expect(app.entry("Pizza")).toBeHidden();
});

test("save and new keeps going", async ({ app, page }) => {
  await app.open(demo({ new: true }));
  for (const [amount, title] of [
    ["5", "Coffee"],
    ["7", "Cake"],
  ] as const) {
    await expect(app.amount).toBeFocused();
    await expect(app.amount).toHaveValue("");
    await page.keyboard.type(amount);
    await page.keyboard.press("Enter");
    await page.keyboard.type(title);
    await page.keyboard.press("Control+Shift+Enter");
    await expect(app.entry(title)).toBeVisible();
  }
});

test("a new expense while one is open leads back to its amount", async ({
  app,
  page,
}) => {
  await app.open(demo({ new: true }));
  await expect(app.amount).toBeFocused();
  await page.keyboard.type("20");
  await app.newExpense.click();
  await expect(app.amount).toBeFocused();
  await page.keyboard.type("5");
  await expect(app.amount).toHaveValue("205");

  await app.save.focus();
  await page.keyboard.press("n");
  await page.keyboard.type("1");
  await expect(app.amount).toHaveValue("2051");
});

test("Enter that is held on New expense stops at the amount", async ({
  app,
  page,
}) => {
  await app.open(demo({ new: true }));
  await app.typeAmount("20");
  await app.title.fill("Pizza");
  await app.newExpense.focus();
  // Without "up" in between the second and the third one count as repeated.
  for (let press = 0; press < 3; press++) await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  await expect(app.amount).toBeFocused();
  await expect(app.title).toHaveValue("Pizza");
});

test.describe("an empty group", () => {
  test.use({ storageState: TRIAL });

  test("its link leads back to the open editor, which closes after saving", async ({
    app,
    page,
  }) => {
    await app.startGroup({ name: "Flat", me: "Robin", people: ["Kim"] });
    const add = page.getByRole("main").getByRole("link", {
      name: "Add expense",
    });
    await add.click();
    await expect(app.amount).toBeFocused();
    await add.click();
    await expect(app.amount).toBeFocused();
    await page.keyboard.type("20");
    await page.keyboard.press("Enter");
    await page.keyboard.type("Bulbs");
    await page.keyboard.press("Enter");
    await expect(app.entry("Bulbs")).toBeVisible();
    await expect(app.amount).toBeHidden();
  });
});

test("the list: move, open, edit, close, delete", async ({ app, page }) => {
  await app.open(demo());
  const first = app.entry("Souvenirs").getByRole("link").first();
  await first.focus();
  await page.keyboard.press("j");
  await page.keyboard.press("j");
  await expect(app.entry("Deposit returned").locator(":focus")).toBeVisible();
  await page.keyboard.press("k");
  await page.keyboard.press("k");
  await expect(first).toBeFocused();

  await page.keyboard.press("Enter");
  await expect(app.details("Souvenirs")).toBeVisible();
  await page.keyboard.press("e");
  await expect(app.amount).toHaveValue("33.50");
  // One thing at a time: the editor, then the entry.
  await page.keyboard.press("Escape");
  await expect(app.amount).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(app.details("Souvenirs")).toBeHidden();

  await first.focus();
  await page.keyboard.press("Delete");
  await expect(app.entry("Souvenirs")).toBeHidden();
  await expect(app.message).toContainText("deleted");
});

test("the focus is on the entry again after its deletion is undone", async ({
  app,
  page,
}) => {
  await page.setViewportSize(PHONE);
  await app.open(demo());
  await app.entry("Souvenirs").getByRole("link").focus();
  await page.keyboard.press("Enter");
  await app.press("More options").press("Enter");
  await page.getByRole("menuitem", { name: "Delete" }).press("Enter");
  await expect(app.entry("Souvenirs")).toBeHidden();
  await app.message.getByRole("button", { name: "Undo" }).press("Enter");
  await expect(app.entry("Souvenirs").getByRole("link")).toBeFocused();
});

test("the palette adds an expense from one line", async ({ app, page }) => {
  await app.open(demo());
  await page.keyboard.press("Control+k");
  await expect(app.dialog.getByRole("combobox")).toBeFocused();
  await page.keyboard.type("pizza 24.50 @mia #food");
  await expect(
    app.dialog.getByRole("option", { name: /^Add Pizza, / }),
  ).toContainText("Mia paid, split equally between 4.");
  await page.keyboard.press("Enter");
  await expect(app.dialog).toBeHidden();
  await expect(app.entry(/pizza/i)).toContainText(money(2450));
});

test("a dialog keeps the focus and gives it back", async ({ app, page }) => {
  await app.open(demo());
  const opener = app.press("Invite");
  await opener.focus();
  await page.keyboard.press("Enter");
  await expect(app.dialog).toBeVisible();
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press("Tab");
    // Between the last and the first control the browser itself has it, or in Firefox the dialog as a whole.
    await expect(
      app.dialog.locator(":focus").or(page.locator("body:focus, dialog:focus")),
    ).toHaveCount((await page.locator("*:focus").count()) ? 1 : 0);
  }
  await page.keyboard.press("Escape");
  await expect(app.dialog).toBeHidden();
  await expect(opener).toBeFocused();
});

test("settling up by keyboard, arrow keys for the choices included", async ({
  app,
  page,
}) => {
  await app.open(demo());
  await app.entry("Souvenirs").waitFor();
  await page.keyboard.press("s");
  await expect(app.dialog).toBeVisible();
  const bank = app.dialog.getByRole("radio", { name: "Bank transfer" });
  await bank.focus();
  await page.keyboard.press("ArrowRight");
  await expect(app.dialog.getByRole("radio", { name: "Cash" })).toBeChecked();
  await tabTo(page, "Mark as paid");
  await page.keyboard.press("Enter");
  await expect(app.message).toContainText("Marked as paid");
  await expect(app.entry("You paid Mia")).toContainText(
    money(myPayment.amount),
  );
});

test("a key works as soon as the page is there", async ({ app, page }) => {
  await page.addInitScript(() => {
    // Called right after React has put the list in, before it does anything else.
    new MutationObserver((_, observer) => {
      if (!document.querySelector("[data-ledger] tr")) return;
      observer.disconnect();
      document.body.dispatchEvent(
        new KeyboardEvent("keydown", { key: "s", code: "KeyS", bubbles: true }),
      );
    }).observe(document, { childList: true, subtree: true });
  });
  await app.open(demo());
  await expect(app.dialog.getByRole("heading").first()).toBeVisible();
  await expect(page).toHaveURL(/settle=1/);
});

test("the heading of a new page takes the focus, but not from a quick hand", async ({
  app,
  page,
}) => {
  const places = page.getByRole("navigation", { name: "FairBuddy" });
  await app.open(demo());
  await places.getByRole("link", { name: "Activity" }).click();
  await expect(
    page.getByRole("heading", { name: "Activity", level: 1 }),
  ).toBeFocused();

  await page.evaluate(() => {
    new MutationObserver((_, observer) => {
      const row = document.querySelector<HTMLElement>("main li a[href*='?g=']");
      if (!location.pathname.endsWith("/groups/") || !row) return;
      observer.disconnect();
      row.focus();
    }).observe(document, { childList: true, subtree: true });
  });
  await places.getByRole("link", { name: "Groups" }).click();
  const row = page.getByRole("main").getByRole("listitem").first();
  await expect(row.getByRole("link")).toBeFocused();
  // It would have been taken away by now.
  await app.loadedAhead();
  await expect(row.getByRole("link")).toBeFocused();
});

test("in a sheet of choices a tap is the end, arrow keys only move", async ({
  app,
  page,
}) => {
  await page.setViewportSize(PHONE);
  await app.open(demo({ new: true }));
  for (const [button, choice, next] of [
    ["Paid by You", "Mia", "Paid by Mia"],
    ["Category: Other", "Transport", "Category: Transport"],
  ] as const) {
    await app.press(button).click();
    await app.dialog.getByRole("radio").first().focus();
    await page.keyboard.press("ArrowDown");
    await expect(app.dialog.getByRole("radio").nth(1)).toBeChecked();
    await expect(app.dialog).toBeVisible();
    // The click that Safari makes of a tap on the label, which knows of no finger.
    await app.dialog
      .getByRole("radio", { name: choice })
      .evaluate((radio: HTMLInputElement) => radio.click());
    await expect(app.dialog).toBeHidden();
    await expect(app.press(next)).toBeVisible();
  }
});

test("the places of the app and the list of all keys", async ({
  app,
  page,
}) => {
  await app.open(demo());
  await app.entry("Souvenirs").waitFor();
  await page.keyboard.press("?");
  await expect(app.dialog).toContainText("Keyboard shortcuts");
  await page.keyboard.press("Escape");
  await expect(app.dialog).toBeHidden();
  await page.keyboard.press("/");
  await expect(page.getByRole("searchbox")).toBeFocused();
  // Letters that are typed are no commands.
  await page.keyboard.type("n");
  await expect(app.amount).toBeHidden();
  await app.heading.click();

  await page.keyboard.press("g");
  await page.keyboard.press("2");
  await expect(app.heading).toHaveText("Flat 12");
  await expect(page).toHaveURL(new RegExp(DEMO_FLAT));
  await page.keyboard.press("g");
  await page.keyboard.press("f");
  await expect(app.heading).toHaveText("Friends");
});

test("single keys can be switched off", async ({ app, page }) => {
  await app.open("settings/?demo=1");
  const single = page.getByRole("switch", {
    name: /^Shortcuts with a single key/,
  });
  await single.focus();
  await page.keyboard.press("Space");
  await expect(single).not.toBeChecked();
  await app.goToGroup("Weekend in Lisbon");
  await page.keyboard.press("n");
  await expect(app.amount).toBeHidden();
  await page.keyboard.press("Control+k");
  await expect(app.dialog).toBeVisible();
});

test("signing in from field to field, back to what is wrong", async ({
  app,
  page,
}) => {
  await app.open("login/");
  await tabTo(page, "Email");
  await page.keyboard.type("ada");
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Email")).toBeFocused();
  await expect(page.getByLabel("Email")).toHaveAccessibleDescription(
    /^Enter an email address/,
  );
});

for (const [size, viewport] of [
  ["phone", PHONE],
  ["desktop", DESKTOP],
] as const) {
  test(`on a ${size} the focus can always be seen`, async ({ app, page }) => {
    await page.setViewportSize(viewport);
    await app.open(demo());
    await app.entry("Souvenirs").waitFor();
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press("Tab");
      const problem = () =>
        page.evaluate(() => {
          const element = document.activeElement;
          if (!element || element === document.body) return null;
          // A radio button or a checkbox is drawn by its label.
          const drawn = element.closest("label") ?? element;
          const styles = [element, drawn].map((part) => getComputedStyle(part));
          const { left, top, width, height } = drawn.getBoundingClientRect();
          const found = document.elementFromPoint(
            left + width / 2,
            top + height / 2,
          );
          const isMarked = styles.some(
            ({ outlineStyle, outlineWidth, boxShadow }) =>
              (outlineStyle !== "none" && outlineWidth !== "0px") ||
              boxShadow !== "none",
          );
          const isCovered = !(drawn.contains(found) || found?.contains(drawn));
          return isMarked && !isCovered
            ? null
            : `${isMarked ? "covered" : "not marked"}: ${drawn.outerHTML.slice(0, 200)}`;
        });
      // Safari scrolls to it a moment later.
      await expect.poll(problem).toBeNull();
    }
  });
}

test("who pays next is chosen for the expense that is open, too", async ({
  app,
  page,
}) => {
  // The balances stand beside the editor only here.
  await page.setViewportSize({ width: 1920, height: 1080 });
  await app.open(demo({ new: true }));
  const payer = page.locator("[name=payer]");
  await expect(app.amount).toBeFocused();
  await page.keyboard.type("20");
  const next = page.getByRole("link", { name: /^Who pays next/ });
  const name = (await next.innerText()).match(/next: (.+)/)![1]!;
  await next.click();
  await expect(app.amount).toBeFocused();
  await expect(app.amount).toHaveValue("20");
  const chosen = payer.locator("option:checked");
  await expect(chosen).toHaveText(new RegExp(`^${name}$`, "i"));

  // Again after another choice, although the address stays the same.
  const [mine] = await payer.locator("option").allInnerTexts();
  await payer.selectOption({ index: mine === name ? 1 : 0 });
  await next.click();
  await expect(chosen).toHaveText(new RegExp(`^${name}$`, "i"));
});
