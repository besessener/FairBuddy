import type { Locator } from "@playwright/test";

import type { App } from "./support/app";
import { HEIGHT, picture, WIDTH } from "./support/picture";
import { expect, test, TRIAL } from "./support/test";
import { settled } from "./support/settled";

test.use({ storageState: TRIAL });

async function openProfile(app: App): Promise<void> {
  await app.press(/^Change: Profile/).click();
  await expect(app.dialog).toContainText("Your profile");
}
/** Somebody with a group whose profile is open. */
async function start(app: App): Promise<void> {
  await app.startGroup({ name: "Oslo", me: "Robin", people: ["Kim"] });
  await app.go("Settings");
  await openProfile(app);
}
const square = (app: App) =>
  app.dialog.getByRole("application", { name: "Your photo" });
/** Where the focus goes when there is no photo any more. */
const first = (app: App) =>
  app.dialog.getByLabel(/^(Add|Take|Choose) a photo$/).first();
/** Hands over the stripes and waits until they lie still in the square. */
async function choose(app: App): Promise<void> {
  await app.givePhoto(picture());
  await expect(app.press("Use photo")).toBeEnabled();
  await settled(app.page);
}

/** Which stripe is at the left, shortly before the middle and at the right of a photo. */
async function stripes(photo: Locator): Promise<string> {
  await expect
    .poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);
  return photo.evaluate((img: HTMLImageElement) => {
    const context = document.createElement("canvas").getContext("2d")!;
    context.canvas.width = context.canvas.height = 100;
    context.drawImage(img, 0, 0, 100, 100);
    return [5, 40, 95]
      .map((x) => {
        const [red, green, blue] = context.getImageData(x, 50, 1, 1).data;
        const most = Math.max(red!, green!, blue!);
        return most === red ? "red" : most === green ? "green" : "blue";
      })
      .join(" ");
  });
}

test("a photo is chosen, shown wherever I am, and removed again", async ({
  app,
}) => {
  await start(app);
  await choose(app);
  await app.press("Use photo").click();
  const mine = app.photos(app.dialog);
  expect(await stripes(mine)).toBe("red green blue");
  await app.press("Save", app.dialog).click();
  await expect(app.message).toContainText("Profile saved");
  await expect(app.dialog).toBeHidden();

  await app.goToGroup("Oslo");
  await app.addExpense("30", "Ferry");
  await app.showBalances();
  await expect(app.photos()).not.toHaveCount(0);
  await app.page.reload();
  await expect(app.photos()).not.toHaveCount(0);

  await app.go("Settings");
  await openProfile(app);
  await expect(app.dialog).toContainText("Everyone in your groups sees it.");
  await app.press("Remove photo", app.dialog).click();
  await expect(mine).toHaveCount(0);
  await expect(first(app)).toBeFocused();
  await app.press("Save", app.dialog).click();
  await expect(app.photos()).toHaveCount(0);

  await app.press("Undo", app.message).click();
  await expect(app.photos()).not.toHaveCount(0);
});

test("the part that is taken follows the finger or the mouse", async ({
  app,
  page,
}) => {
  await start(app);
  await choose(app);
  const box = (await square(app).boundingBox())!;
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + 10, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 10, y, { steps: 4 });
  await page.mouse.up();
  await app.press("Use photo").click();
  expect(await stripes(app.photos(app.dialog))).toBe("red red green");

  // What is tapped comes to the middle.
  await choose(app);
  await square(app).click({ position: { x: box.width - 5, y: 20 } });
  await app.press("Use photo").click();
  expect(await stripes(app.photos(app.dialog))).toBe("green green blue");
});

test("the keyboard moves and zooms it too", async ({ app, page }) => {
  await start(app);
  await choose(app);
  await expect(square(app)).toBeFocused();
  const zoom = app.dialog.getByRole("slider", { name: "Zoom" });
  await expect(zoom).toHaveValue("1");
  for (let step = 0; step < 6; step += 1) {
    await page.keyboard.press("ArrowRight");
  }
  for (let step = 0; step < 12; step += 1) await page.keyboard.press("+");
  await expect(zoom).toHaveAttribute("aria-valuetext", "314 %");
  await app.press("Use photo").click();
  expect(await stripes(app.photos(app.dialog))).toBe("red red green");

  await choose(app);
  await zoom.focus();
  await page.keyboard.press("End");
  await expect(zoom).toHaveValue("8");
  await app.press("Use photo").click();
  expect(await stripes(app.photos(app.dialog))).toBe("green green green");
});

test("a photo that a phone has stored lying on its side stands upright", async ({
  app,
  page,
}) => {
  await start(app);
  const bytes = await page.evaluate(
    async ([width, height]) => {
      const canvas = document.createElement("canvas");
      const context = canvas.getContext("2d")!;
      canvas.width = width!;
      canvas.height = height!;
      // From top to bottom, and with the turn from left to right the other way round.
      ["blue", "green", "red"].forEach((color, index) => {
        context.fillStyle = color;
        context.fillRect(0, (index * height!) / 3, width!, height! / 3);
      });
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg"),
      );
      return [...new Uint8Array(await blob!.arrayBuffer())];
    },
    [HEIGHT, WIDTH],
  );
  // Says "turn by 90 degrees to the right" as cameras do.
  const turned = Buffer.from(
    "ffe10022" +
      "457869660000" +
      "4d4d002a00000008" +
      "0001" +
      "0112000300000001" +
      "00060000" +
      "00000000",
    "hex",
  );
  const jpeg = Buffer.from(bytes);
  await app.givePhoto({
    name: "side.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.concat([jpeg.subarray(0, 2), turned, jpeg.subarray(2)]),
  });
  await app.press("Use photo").click();
  expect(await stripes(app.photos(app.dialog))).toBe("red green blue");
});

test("what is no picture is refused, and going back changes nothing", async ({
  app,
  page,
  browserName,
}) => {
  await start(app);
  await app.givePhoto({
    name: "holiday.png",
    mimeType: "image/png",
    buffer: Buffer.from("no picture"),
  });
  const refusal = app.dialog.getByText("This file is not a picture.");
  await expect(refusal).toBeVisible();
  await expect(app.dialog).toContainText("Your profile");

  await choose(app);
  await expect(refusal).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(app.dialog).toContainText("Your profile");
  await expect(app.photos(app.dialog)).toHaveCount(0);

  // The browser shows these, but cannot turn them into a photo. Firefox and Safari can.
  const answer = browserName === "chromium" ? refusal : refusal.or(square(app));
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>';
  const { name, mimeType, buffer } = picture();
  for (const file of [
    { name: "logo.svg", mimeType: "image/svg+xml", buffer: Buffer.from(svg) },
    { name, mimeType, buffer: buffer.subarray(0, buffer.length / 2) },
  ]) {
    await app.givePhoto(file);
    await expect(answer).toBeVisible();
    if (await square(app).isVisible()) await page.keyboard.press("Escape");
    await expect(square(app)).toHaveCount(0);
    await choose(app);
    await app.press("Back", app.dialog).click();
    await expect(refusal).toHaveCount(0);
  }
});

test("cropping is a step in the same dialog, and every way leads back", async ({
  app,
  page,
}) => {
  await start(app);
  // Another dialog would come up from below, with the page bright behind it for a moment.
  await app.dialog.evaluate((dialog) => (dialog.dataset.same = "yes"));
  const same = page.locator("dialog[open][data-same]");
  for (const leave of [
    () => app.press("Back", app.dialog).click(),
    () => app.press("Close", app.dialog).click(),
    () => page.keyboard.press("Escape"),
    () => page.goBack(),
  ]) {
    await choose(app);
    await expect(same).toContainText("Position your photo");
    await leave();
    await expect(same).toContainText("Your profile");
    await expect(app.press("Save", app.dialog)).toBeFocused();
  }
  await page.goBack();
  await expect(app.dialog).toBeHidden();
  await expect(page).toHaveURL(/settings/);
});

test("going back while the photo is being made leaves it out", async ({
  app,
  page,
}) => {
  await start(app);
  await page.evaluate(() => {
    const convert = OffscreenCanvas.prototype.convertToBlob;
    OffscreenCanvas.prototype.convertToBlob = async function (options) {
      await new Promise((resolve) => addEventListener("go-on", resolve));
      const jpeg = await convert.call(this, options);
      document.documentElement.dataset.made = "yes";
      return jpeg;
    };
  });
  await choose(app);
  await app.press("Use photo").click();
  await expect(
    app.dialog.getByRole("button", { name: "One moment" }),
  ).toBeVisible();
  await app.press("Back", app.dialog).click();
  await page.evaluate(() => dispatchEvent(new Event("go-on")));
  await expect(page.locator("html")).toHaveAttribute("data-made", "yes");
  await settled(page);
  await expect(app.dialog).toContainText("Your profile");
  await expect(app.photos(app.dialog)).toHaveCount(0);
});
