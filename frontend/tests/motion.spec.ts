import type { Page } from "@playwright/test";

import { demo } from "./support/demo";
import { expect, PHONE, test } from "./support/test";

test.use({ viewport: PHONE });

/** What is moving right now, longer than a blink. */
const moving = (page: Page) =>
  page.evaluate(
    () =>
      document
        .getAnimations()
        .filter(
          (animation) =>
            Number(animation.effect?.getComputedTiming().duration) > 10,
        ).length,
  );

for (const [reducedMotion, moves] of [
  ["no-preference", true],
  ["reduce", false],
] as const) {
  test(`a sheet ${moves ? "slides in" : "is just there"} with "${reducedMotion}"`, async ({
    app,
    page,
  }) => {
    await page.emulateMedia({ reducedMotion });
    await app.open(demo({ new: true }));
    await page.evaluate(() => {
      const seen = { max: 0 };
      Object.assign(window, { seen });
      const look = () => {
        seen.max = Math.max(seen.max, document.getAnimations().length);
        requestAnimationFrame(look);
      };
      look();
    });
    await app.press("Paid by You").click();
    await expect(app.dialog).toBeVisible();
    await app.press("Close", app.dialog).click();
    await expect(app.dialog).toBeHidden();
    const { max } = await page.evaluate(
      () => (window as unknown as { seen: { max: number } }).seen,
    );
    expect(max > 0).toBe(moves);
    await expect.poll(() => moving(page)).toBe(0);
  });
}

test("with the colors of the system everything keeps an edge", async ({
  app,
  page,
}) => {
  await page.emulateMedia({ forcedColors: "active" });
  await app.open(demo());
  const invite = app.press("Invite");
  await expect(invite).toHaveCSS("border-top-style", "solid");
  const chosen = page.getByRole("radio", { name: "Expenses" }).locator("..");
  await expect(chosen).toHaveCSS("outline-style", "solid");
  await expect(
    page.getByRole("radio", { name: "Balances" }).locator(".."),
  ).toHaveCSS("outline-style", "none");

  // A camera needs dark on light, whatever the system wants.
  await app.press(/Settle up/).click();
  const code = page.getByRole("img", { name: /^Bank QR code/ });
  const adjust = await code.evaluate((element) =>
    // Safari has no such colors, and so nothing to keep away.
    CSS.supports("forced-color-adjust", "none")
      ? getComputedStyle(element).forcedColorAdjust
      : "none",
  );
  expect(adjust).toBe("none");
});

test("more contrast is given where it is asked for", async ({ app, page }) => {
  await app.open(demo());
  const color = () =>
    page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue("--muted"),
    );
  const usual = await color();
  await page.emulateMedia({ contrast: "more" });
  expect(await color()).not.toBe(usual);
});
