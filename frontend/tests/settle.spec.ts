import { epcPayload } from "../app/lib/payments/bank";
import type { App } from "./support/app";
import { demo, lisbon, memberCalled, money, myPayment } from "./support/demo";
import { readQr } from "./support/qr";
import { DESKTOP, expect, test, TRIAL } from "./support/test";

const MIA_ACCOUNT = {
  name: "Mia Example",
  iban: "DE89370400440532013000",
  bic: null,
};
const half = Math.round(myPayment.amount / 2);

/** What a banking app has to find in the code: Ada pays Mia. */
function bankCode(cents: number): string {
  const bytes = epcPayload(MIA_ACCOUNT, cents, `${lisbon.name}, Ada`);
  return new TextDecoder().decode(bytes!);
}

async function openMyPayment(app: App): Promise<void> {
  await app.open(demo());
  await app.press(/Settle up/).click();
  await expect(
    app.page.getByRole("heading", { name: "You pay Mia" }),
  ).toBeVisible();
}

test("the one payment I have to make is one tap away, with everything the bank asks for", async ({
  app,
  page,
}) => {
  await openMyPayment(app);
  await expect(app.amount).toHaveValue((myPayment.amount / 100).toFixed(2));
  for (const text of [
    "Mia Example",
    "DE89 3704 0044 0532 0130 00",
    `${lisbon.name}, Ada`,
  ]) {
    await expect(page.getByRole("definition").getByText(text)).toBeVisible();
  }
  await expect(page.getByText("FairBuddy does not move money.")).toBeVisible();
});

test("the bank code holds the account, the amount and the reference", async ({
  app,
  page,
}) => {
  await openMyPayment(app);
  const code = (amount: number) =>
    page.getByRole("img", { name: `Bank QR code for ${money(amount)}` });
  expect(await readQr(code(myPayment.amount))).toBe(bankCode(myPayment.amount));

  // The code follows the amount.
  await app.choose(`Half ${money(half)}`);
  expect(await readQr(code(half))).toBe(bankCode(half));

  await app.press("Larger").click();
  const large = page.getByRole("dialog", { name: /^Bank QR code/ });
  expect(await readQr(large.getByRole("img"))).toBe(bankCode(half));
});

test("copying the IBAN gives the digits only, and the way back asks what happened", async ({
  app,
  page,
  browserName,
}) => {
  test.skip(
    browserName !== "chromium",
    "Only Chromium lets a test read the clipboard",
  );
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await openMyPayment(app);
  await app.choose(`Half ${money(half)}`);
  await app.press("Copy: IBAN").click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    MIA_ACCOUNT.iban,
  );

  // Back from the banking app.
  await page.evaluate(() =>
    document.dispatchEvent(new Event("visibilitychange")),
  );
  const question = page.getByRole("group", {
    name: `Did you send ${money(half)} to Mia?`,
  });
  await question.getByRole("button", { name: "Yes, mark as paid" }).click();
  const left = money(myPayment.amount - half);
  await expect(app.message).toContainText(`${money(half)} paid, ${left} left.`);
  await expect(app.entry("You paid Mia")).toContainText("waiting for Mia");
  await app.openEntry("You paid Mia");
  await expect(app.details("You paid Mia")).toContainText(money(half));
  await expect(app.details("You paid Mia")).toContainText(/bank transfer/i);

  // It is answered, so the rest does not ask again.
  await app.open(demo());
  await app.press(/Settle up/).click();
  await expect(app.press("Mark as paid")).toBeVisible();
  await expect(question).toBeHidden();
});

test("paying a part leaves the rest open, and Undo takes it back", async ({
  app,
}) => {
  await openMyPayment(app);
  await app.choose(`Half ${money(half)}`);
  await expect(app.page.getByRole("main").or(app.dialog).last()).toContainText(
    `${money(myPayment.amount - half)} stays open.`,
  );
  await app.press("Mark as paid").click();
  await expect(app.message).toContainText(
    `${money(half)} paid, ${money(myPayment.amount - half)} left.`,
  );
  const balances = await app.showBalances();
  const me = balances.getByRole("button", { name: /^You owe/ });
  await expect(me).toContainText(money(myPayment.amount - half));

  await app.message.getByRole("button", { name: "Undo" }).click();
  await expect(me).toContainText(money(myPayment.amount));
});

test("the same payment twice is asked about", async ({ app, page }) => {
  await app.open(demo());
  await app.showBalances();
  const pay = async () => {
    await app.press("Record another payment").click();
    await page
      .getByRole("combobox", { name: "From" })
      .selectOption({ label: "Jonas" });
    await page
      .getByRole("combobox", { name: "To" })
      .selectOption({ label: "You" });
    await app.amount.fill("5");
    await app.press("Got the money").click();
  };
  await pay();
  await expect(app.message).toContainText("Marked as paid");
  await app.message.getByRole("button", { name: "Close message" }).click();

  await pay();
  await app.press("Yes, another one").click();
  await expect(app.message).toContainText("Marked as paid");
});

test("a payment to me can be confirmed", async ({ app }) => {
  await app.open(demo());
  await app.press("Got it").click();
  await expect(app.message).toContainText(`${money(2000)} from Ben confirmed.`);
  await expect(app.press("Got it")).toBeHidden();
  await app.openEntry("Ben paid you");
  await expect(app.details("Ben paid you")).toContainText("Confirmed by you");
});

test("a payment that never arrived is open again", async ({ app }) => {
  const ben = memberCalled("Ben");
  await app.open(demo());
  await app.press("Not received").click();
  await expect(app.message).toContainText(
    `Ben will see this, and ${money(2000)} is open again.`,
  );
  const balances = await app.showBalances();
  await expect(balances.getByRole("button", { name: /^Ben/ })).toContainText(
    money(ben.balance - 2000),
  );
});

test("every suggested payment says why", async ({ app, page }) => {
  await app.open(demo());
  await app.showBalances();
  await page.getByText("Why these payments?").first().click();
  await expect(page.getByRole("main")).toContainText(
    `You owe ${money(-memberCalled("Ada").balance)} in total, Mia gets back ${money(memberCalled("Mia").balance)}.`,
  );
});

test.describe("when friends owe me", () => {
  test.use({ storageState: TRIAL });

  test("they scan my PayPal code, which knows the amount, or get a reminder", async ({
    app,
    page,
  }) => {
    await app.startGroup({ name: "Cabin", me: "Robin", people: ["Kim"] });
    const group = page.url();
    await page.goto("settings/#payment");
    await app.press("Add: PayPal").click();
    const handle = app.dialog.getByRole("textbox", { name: /^PayPal/ });
    await handle.fill("robin@example.com");
    await app.press("Save", app.dialog).click();
    await expect(handle).toHaveAccessibleDescription(
      /This is an email address\./,
    );
    await handle.fill("https://www.paypal.com/paypalme/RobinExample");
    await app.press("Save", app.dialog).click();
    await expect(app.dialog).toBeHidden();

    await page.goto(group);
    await app.addExpense("25", "Firewood");
    await app.press(/Settle up/).click();
    const code = page.getByRole("img", {
      name: `PayPal QR code for ${money(1250, "USD")}`,
    });
    expect(await readQr(code)).toBe("https://paypal.me/RobinExample/12.50USD");

    await app.press("Send a reminder").click();
    const message = page.getByRole("textbox", { name: "Message" });
    await expect(message).toHaveValue(
      /^Hi Kim, there's still \$12\.50 open for Cabin\..*RobinExample/s,
    );
    await app.choose("Funny");
    await expect(message).toHaveValue(/my wallet misses \$12\.50/);
    await app.choose("Deutsch");
    await expect(message).toHaveValue(/^Hallo Kim, mein Geldbeutel vermisst/);
    await expect(
      app.dialog.getByRole("heading", { name: "Reminder for Kim" }),
    ).toBeVisible();
    // On a phone it is a dialog of its own.
    await app.press(app.isPhone ? "Close" : "Back", app.dialog).click();

    await app.press("Got the money").click();
    await expect(app.message).toContainText("Marked as paid");
    await expect(page.getByText("All settled up").first()).toBeVisible();
  });

  // There the choice is a dialog with an address of its own: closing it must not call the next one off.
  test("on a desktop one of several payments opens with one click", async ({
    device,
  }) => {
    const app = await device({ storageState: TRIAL, viewport: DESKTOP });
    const { page } = app;
    await app.startGroup({
      name: "Cabin",
      me: "Robin",
      people: ["Kim", "Lee"],
    });
    await app.addExpense("30", "Firewood");
    await page.goto(`${page.url()}&settle=1`);
    await app.press(/Lee pays you/, app.dialog).click();
    await expect(
      app.dialog.getByRole("heading", { name: "Lee pays you" }),
    ).toBeVisible();
    await expect(app.amount).toHaveValue("10.00");
  });

  test("the start page keeps what I owe apart from what I get back", async ({
    app,
    page,
  }) => {
    await app.startGroup({ name: "Cabin", me: "Robin", people: ["Kim"] });
    await app.addExpense("25", "Firewood");
    await app.startGroup({ name: "Boat", people: ["Lee"] });
    await app.newExpense.click();
    await app.typeAmount("40");
    if (app.isPhone) {
      await app.press("Paid by You").click();
      await app.dialog.getByText("Lee", { exact: true }).click();
    } else {
      await page.getByRole("combobox", { name: "Paid by" }).selectOption("Lee");
    }
    await app.save.click();
    await expect(app.save).toBeHidden();

    await app.go("Groups");
    const main = page.getByRole("main");
    await expect(
      main.getByRole("link", { name: /Settle up with Lee/ }),
    ).toContainText(money(2000, "USD"));
    await main.getByRole("link", { name: /You get back \$12\.50/ }).click();
    await expect(app.press("Got the money")).toBeVisible();
  });
});
