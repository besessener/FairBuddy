import { demo } from "./support/demo";
import { DESKTOP, expect, PHONE, stored, test } from "./support/test";

for (const viewport of [PHONE, DESKTOP]) {
  test(`the start page at ${viewport.width} pixels: title, wordmark and fonts`, async ({
    app,
    page,
  }) => {
    await page.setViewportSize(viewport);
    await app.open("./");
    await expect(page).toHaveTitle("FairBuddy");
    await expect(app.heading).toContainText("who paid what");
    await expect(app.page.getByRole("banner")).toContainText("FairBuddy");
    await expect(app.heading).toBeInViewport({ ratio: 1 });
    await expect(app.press("Try it without an account")).toBeInViewport();

    const failed = await page.evaluate(async () => {
      const faces = [...(await document.fonts.ready)];
      return (
        faces
          // The stand-in while a font loads needs a font of the system, which a server may lack.
          .filter(({ family }) => !family.includes("Fallback"))
          .filter(({ status }) => status === "error")
          .map(({ family, status }) => `${family}: ${status}`)
      );
    });
    expect(failed).toEqual([]);
    const isThere = (font: string) =>
      page.evaluate((font) => document.fonts.check(font), font);
    const families = await page
      .getByRole("banner")
      .getByText("Buddy")
      .evaluate((element) =>
        [element, document.body].map(
          (part) => getComputedStyle(part).fontFamily.split(",")[0]!,
        ),
      );
    for (const family of families)
      expect(await isThere(`700 16px ${family}`)).toBe(true);
  });
}

test("on a desktop the wordmark is always there and leads home", async ({
  app,
  page,
}) => {
  await page.setViewportSize(DESKTOP);
  await app.open("friends/?demo=1");
  const wordmark = page.getByRole("link", { name: "FairBuddy", exact: true });
  await expect(wordmark).toBeInViewport({ ratio: 1 });
  // Both halves have to fit, whatever the letters weigh.
  const isCut = await wordmark.evaluate(
    (element) => element.scrollWidth > element.clientWidth,
  );
  expect(isCut).toBe(false);
  await wordmark.click();
  await expect(page).toHaveURL(/\/groups\//);
});

test("on a phone a page starts with its title, and the brand is at the end of the settings", async ({
  app,
  page,
}) => {
  await page.setViewportSize(PHONE);
  await app.open("friends/?demo=1");
  await expect(page.getByRole("banner")).toHaveCount(0);
  const status = (await app.status.boundingBox())!;
  expect(status.y).toBe(0);
  const title = (await app.heading.boundingBox())!;
  expect(title.y - status.height).toBeLessThan(24);

  await app.go("Settings");
  const about = page.getByRole("region", { name: "About" });
  const brand = about.getByRole("paragraph").filter({ hasText: "FairBuddy" });
  await brand.scrollIntoViewIfNeeded();
  await expect(brand).toBeInViewport({ ratio: 1 });
});

for (const [theme, colorScheme] of [
  ["dark", "light"],
  ["light", "dark"],
] as const) {
  test.describe(`${theme} was chosen, the system is ${colorScheme}`, () => {
    test.use({
      colorScheme,
      storageState: stored({ "fairbuddy.prefs": { theme, lang: "de" } }),
    });

    test("no frame has the wrong theme or language", async ({ app, page }) => {
      await page.addInitScript(() => {
        const frames: string[] = [];
        Object.assign(window, { frames_: frames });
        const look = () => {
          const { dataset, lang } = document.documentElement;
          const color = document.body
            ? getComputedStyle(document.body).backgroundColor
            : "";
          if (color) frames.push(`${dataset.theme} ${lang} ${color}`);
          requestAnimationFrame(look);
        };
        requestAnimationFrame(look);
      });
      await app.open(demo());
      await expect(app.entry("Souvenirs")).toBeVisible();
      const frames = await page.evaluate(
        () => (window as unknown as { frames_: string[] }).frames_,
      );
      const seen = [...new Set(frames)];
      expect(seen).toHaveLength(1);
      expect(seen[0]).toMatch(new RegExp(`^${theme} de `));
    });
  });
}

test("the legal notice is one tap away, with and without an account", async ({
  app,
  page,
}) => {
  const legal = page.getByRole("link", { name: /^Legal notice/ });
  for (const path of ["", "login/", "privacy/", "settings/?demo=1"]) {
    await app.open(path);
    await expect(legal).toHaveAttribute("href", "https://example.com/legal");
  }
});
