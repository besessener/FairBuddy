import {
  joinGroup,
  newExpense,
  newGroup,
  newPerson,
  type Person,
} from "./support/people";
import { DESKTOP, expect, PHONE, test } from "./support/test";

/** Ada has seen everything up to now. */
async function together(ada: Person, ben: Person, name: string) {
  const { id } = await newGroup(ada, name);
  await joinGroup(ben, ada, id);
  await ada.api.updateGroupLink(id, { seen: 2 });
  return id;
}

for (const [where, viewport] of [
  ["the tab bar", PHONE],
  ["the narrow sidebar", { width: 800, height: 900 }],
  ["the wide sidebar", DESKTOP],
] as const) {
  test(`${where} counts what others did until Activity was open`, async ({
    device,
  }, info) => {
    const [ada, ben] = await Promise.all([newPerson("Ada"), newPerson("Ben")]);
    const [cabin, loud] = [
      await together(ada, ben, "Cabin"),
      await together(ada, ben, "Loud"),
    ];
    await ada.api.updateGroupLink(loud, { muted: true });
    await newExpense(ada, cabin, 500, "Mine");
    await newExpense(ben, cabin, 1000, "Firewood");
    await newExpense(ben, cabin, 2000, "Cheese");
    await newExpense(ben, loud, 3000, "Drums");

    const app = await device({ storageState: ada.signedIn, viewport });
    await app.open("groups/");
    const { page } = app;
    const activity = page
      .getByRole("navigation", { name: "FairBuddy" })
      .getByRole("link", { name: /^Activity/ });
    await expect(activity).toHaveAccessibleName("Activity (2 new)");
    await expect(activity.getByText("2", { exact: true })).toBeVisible();
    await info.attach("number", {
      body: await page.screenshot(),
      contentType: "image/png",
    });

    await activity.click();
    const rows = page.getByRole("main").getByRole("listitem");
    const isNew = rows.filter({ hasText: "New:" });
    await expect(isNew).toHaveCount(3);
    await expect(isNew.filter({ hasText: "Mine" })).toHaveCount(0);
    await expect(activity).toHaveAccessibleName("Activity");
    // Looking at them has made them old, but not under the eyes of the reader.
    await expect(isNew).toHaveCount(3);
    await info.attach("list", {
      body: await page.screenshot(),
      contentType: "image/png",
    });

    await page.reload();
    await expect(rows.filter({ hasText: "Cheese" })).toBeVisible();
    await expect(isNew).toHaveCount(0);
    await expect(activity).toHaveAccessibleName("Activity");
  });
}

test("more than nine is 9+, and one look is enough for more than a page", async ({
  device,
}) => {
  const [ada, ben] = await Promise.all([newPerson("Ada"), newPerson("Ben")]);
  const id = await together(ada, ben, "Cabin");
  for (let count = 1; count <= 32; count += 1) {
    await newExpense(ben, id, count * 100, `Round ${count}`);
  }
  const app = await device({ storageState: ada.signedIn, viewport: PHONE });
  await app.open("groups/");
  const activity = app.page.getByRole("link", { name: /^Activity/ });
  await expect(activity).toHaveAccessibleName("Activity (32 new)");
  await expect(activity.getByText("9+")).toBeVisible();
  await activity.click();
  await expect(app.page.getByText("Round 32").first()).toBeVisible();
  await expect(activity).toHaveAccessibleName("Activity");
});
