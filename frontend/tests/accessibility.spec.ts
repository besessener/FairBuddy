import AxeBuilder from "@axe-core/playwright";

import { oddities } from "./support/look";
import { screensFor, show } from "./support/screens";
import { DESKTOP, expect, PHONE, setPrefs, test } from "./support/test";
import { settled } from "./support/settled";
import type { App } from "./support/app";
import { demo } from "./support/demo";

const TAGS = [
  ...["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
  "best-practice",
];
const ACCENTS = ["marigold", "lime", "rose", "mint", "sky", "lilac"] as const;

async function expectAccessible({ page }: App): Promise<void> {
  await settled(page);
  const { violations } = await new AxeBuilder({ page })
    // There are no frames. The other mode opens a second page for them, which takes three times as long.
    .setLegacyMode()
    .options({ resultTypes: ["violations"] })
    .withTags(TAGS)
    .analyze();
  const found = violations.map(({ id, nodes }) => ({
    id,
    nodes: nodes.map(({ target, failureSummary }) => [target, failureSummary]),
  }));
  expect.soft(found).toEqual([]);
}

for (const [size, viewport] of [
  ["phone", PHONE],
  ["desktop", DESKTOP],
] as const) {
  test.describe(`on a ${size}`, () => {
    test.use({ viewport });

    for (const screen of screensFor(size)) {
      test(screen.name, async ({ device, browserName, watch }) => {
        // A wrong address, a group that is not there, and no room for another account.
        watch.allow(screen.reports ?? /status of 40[49]/);
        // The other engines render the same markup: light and dark in one size and language will do.
        test.skip(browserName !== "chromium" && size !== "phone", "Chromium");
        const app = await show(screen, device, {
          viewport,
          hasTouch: size === "phone",
        });

        await test.step("looks like the other screens", async () => {
          expect.soft(await oddities(app.page)).toEqual([]);
        });

        const languages =
          browserName === "chromium"
            ? (["en", "de"] as const)
            : ["en" as const];
        for (const lang of languages) {
          for (const theme of ["light", "dark"] as const) {
            await setPrefs(app.page, { lang, theme });

            await test.step(`${lang}, ${theme}`, () => expectAccessible(app));
          }
        }
      });
    }

    test("the group in every accent colour", async ({ app, browserName }) => {
      test.skip(browserName !== "chromium", "The colors are the same");
      await app.open(demo());
      await app.showBalances();
      for (const accent of ACCENTS) {
        for (const theme of ["light", "dark"] as const) {
          await setPrefs(app.page, { accent, theme });

          await test.step(`${accent}, ${theme}`, () => expectAccessible(app));
        }
      }
    });
  });
}
