import type { Page } from "@playwright/test";

import { demo, DEMO_ENTRY, money } from "./support/demo";
import { screensFor, show } from "./support/screens";
import { type Device, expect, PHONE, test } from "./support/test";

/** 1280 x 1024 at 400 %. */
const ZOOMED = { width: 320, height: 256 };
const NARROW = { width: 320, height: 640 };

/** What is wider than the page or an open dialog, so that somebody had to scroll sideways to read it. */
const tooWide = (page: Page) =>
  page.evaluate(() => {
    const boxes = [
      document.documentElement,
      ...document.querySelectorAll("dialog[open], :popover-open"),
    ];
    return boxes
      .filter(({ scrollWidth, clientWidth }) => scrollWidth > clientWidth)
      .map((box) => `${box.tagName}: ${box.scrollWidth} > ${box.clientWidth}`);
  });

interface Text {
  text: string;
  words: number;
  lines: number;
  left: number;
  right: number;
}

/** Every text that is on the screen, with the place that it takes. */
const texts = (page: Page) =>
  page.evaluate(() => {
    const found: Text[] = [];
    const nodes = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT,
    );
    while (nodes.nextNode()) {
      const text = nodes.currentNode.textContent!.trim();
      const parent = nodes.currentNode.parentElement!;
      if (!text || !parent.checkVisibility() || parent.closest(".sr-only"))
        continue;
      const range = document.createRange();
      range.selectNodeContents(nodes.currentNode);
      const tops = [...range.getClientRects()].map(({ top }) => top);
      const { left, right, top, bottom } = range.getBoundingClientRect();
      if (bottom <= 0 || top >= innerHeight) continue;
      const words = text.split(/\s+/).length;
      found.push({ text, words, lines: new Set(tops).size, left, right });
    }
    return found;
  });

/** Broken in the middle of its words, letter by letter: its place has become too narrow. */
const isShredded = ({ text, words, lines }: Text) =>
  lines > words + 1 && text.length / lines < 3;

const largeText = (page: Page) =>
  page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
  });

/** WCAG 1.4.12. */
const spacedText = (page: Page) =>
  page.evaluate(() => {
    for (const element of document.querySelectorAll<HTMLElement>("body *")) {
      element.style.lineHeight = "1.5";
      element.style.letterSpacing = "0.12em";
      element.style.wordSpacing = "0.16em";
    }
  });

for (const screen of screensFor("phone")) {
  test(`${screen.name} fits at 400 % zoom and with large text`, async ({
    device,
    watch,
  }) => {
    watch.allow(screen.reports ?? /status of 40[49]/);
    const { page } = await show(screen, device, { viewport: NARROW });
    expect.soft(await tooWide(page), "320 x 640").toEqual([]);
    await page.setViewportSize(ZOOMED);
    expect.soft(await tooWide(page), "320 x 256").toEqual([]);
    await page.setViewportSize(PHONE);
    await largeText(page);
    expect.soft(await tooWide(page), "text at 200 %").toEqual([]);
    const shredded = (await texts(page)).filter(isShredded);
    expect.soft(shredded, "words at 200 %").toEqual([]);
  });
}

/** Common phones: the page without the bars of the browser, and what gestures and the camera cover at the edges. */
const PHONES = [
  { width: 360, height: 640, top: 0, bottom: 0 },
  { width: 360, height: 746, top: 0, bottom: 24 },
  { width: 390, height: 844, top: 47, bottom: 34 },
  { width: 412, height: 892, top: 0, bottom: 24 },
  { width: 440, height: 956, top: 62, bottom: 34 },
];

for (const [name, path] of Object.entries({
  "a new expense": demo({ new: true }),
  "editing an expense": demo({ e: DEMO_ENTRY, edit: true }),
  "recording a payment": demo({ settle: true }),
})) {
  test(`${name} fits on a phone, so there is nothing to scroll`, async ({
    browserName,
    device,
  }) => {
    const { page } = await device({ viewport: PHONE });
    // The places for the camera and the line at the bottom can only be tried in Chromium.
    const cdp =
      browserName === "chromium"
        ? await page.context().newCDPSession(page)
        : null;
    for (const { width, height, top, bottom } of PHONES) {
      await page.setViewportSize({ width, height });
      await cdp?.send("Emulation.setSafeAreaInsetsOverride", {
        insets: { top, bottom, left: 0, right: 0 },
      });
      await page.goto(path);
      // Below it is the slab of the group, until the task covers it.
      await expect(page.locator("main .slab").last()).toBeVisible();
      await expect
        .soft(async () => {
          const hidden = await page.evaluate(
            () => document.documentElement.scrollHeight - innerHeight,
          );
          expect(hidden).toBe(0);
        }, `${width} x ${height}`)
        .toPass({ timeout: 3000 });
    }
  });
}

/** Some phones cannot be tried on a computer, so the styles are told what holds there. */
const withStyles =
  (device: Device, change: (styles: string) => string): Device =>
  async (options) => {
    const app = await device(options);
    await app.page.route(/\.css$/, async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, body: change(await response.text()) });
    });
    return app;
  };

/** Installed on Android, Chrome counts the bars of the phone in dvh, although the page does not lie below them. */
const asInstalledOnAndroid = (device: Device): Device =>
  withStyles(device, (styles) =>
    styles
      // Not in the name of a class.
      .replace(/(?<!\\[(,])100dvh/g, "calc(100dvh + 56px)")
      .replace(/\(display-mode:\s*standalone\)/g, "all"),
  );

test("Firefox, which keeps off the buttons of the phone by itself, has no empty strip below the tabs", async ({
  browserName,
  device,
}) => {
  const { page } = await withStyles(device, (styles) =>
    styles.replace(/env\(safe-area-inset-bottom\)/g, "48px"),
  )({ viewport: PHONE });
  await page.goto("groups/");
  const bar = page.locator("nav.fixed");
  await expect(bar).toHaveJSProperty(
    "offsetHeight",
    browserName === "firefox" ? 65 : 65 + 48,
  );
});

/** How far the page scrolls although all of it is in view, and how far a dialog reaches out of the screen. */
const inVain = () => {
  const texts = document.createTreeWalker(
    document.querySelector("main")!,
    NodeFilter.SHOW_TEXT,
  );
  const range = document.createRange();
  let end = 0;
  while (texts.nextNode()) {
    const { parentElement } = texts.currentNode;
    if (!parentElement!.checkVisibility() || parentElement!.closest("dialog"))
      continue;
    range.selectNodeContents(texts.currentNode);
    end = Math.max(end, range.getBoundingClientRect().bottom + scrollY);
  }
  const bar = document.querySelector("nav.fixed")?.clientHeight ?? 0;
  const dialog = document.querySelector("dialog[open]");
  const { top, bottom } = dialog?.getBoundingClientRect() ?? {
    top: 0,
    bottom: 0,
  };
  return {
    page:
      end > innerHeight - bar
        ? 0
        : document.documentElement.scrollHeight - innerHeight,
    dialog: Math.max(0, -top, bottom - innerHeight),
  };
};

for (const screen of screensFor("phone")) {
  test(`${screen.name} scrolls only if it has to, also installed on Android`, async ({
    browserName,
    device,
    watch,
  }) => {
    test.skip(browserName !== "chromium", "It is about Chrome");
    watch.allow(screen.reports ?? /status of 40[49]/);
    const { page } = await show(screen, asInstalledOnAndroid(device), {
      viewport: { width: 360, height: 780 },
    });
    await expect
      .poll(() => page.evaluate(inVain))
      .toEqual({ page: 0, dialog: 0 });
  });
}

for (const screen of screensFor("phone").filter(({ name }) =>
  ["landing", "home", "group with a message", "editor"].includes(name),
)) {
  test(`${screen.name} keeps clear of the camera when the phone lies on its side`, async ({
    browserName,
    device,
  }) => {
    test.skip(
      browserName !== "chromium",
      "Only Chromium lets a test place the camera",
    );
    const { page } = await show(screen, device, {
      viewport: { width: 844, height: 390 },
    });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setSafeAreaInsetsOverride", {
      insets: { top: 0, bottom: 21, left: 59, right: 59 },
    });
    const covered = (await texts(page)).filter(
      ({ left, right }) => left < 59 || right > 844 - 59,
    );
    expect(covered).toEqual([]);
  });
}

test("a menu fills the phone, a question only its lower edge", async ({
  device,
}) => {
  const app = await device({ viewport: PHONE });
  const { page } = app;
  const dialog = page.getByRole("dialog");
  const box = () =>
    dialog.evaluate((element) => {
      const { top, height } = element.getBoundingClientRect();
      const last = [...element.querySelectorAll(".slab, .foot")].at(-1)!;
      return {
        top,
        height,
        foot: Math.round(last.getBoundingClientRect().bottom),
      };
    });
  const filled = { top: 0, height: PHONE.height, foot: PHONE.height };

  await app.open(demo({ view: "settings" }));
  for (const name of [
    "Change emoji, colour and photo",
    "Usual split",
    "Invite",
  ]) {
    await page.getByRole("button", { name }).first().click();
    await expect
      .soft(async () => expect(await box()).toEqual(filled), name)
      .toPass({ timeout: 3000 });
    await dialog.getByRole("button", { name: "Close" }).click();
    await expect(dialog).toBeHidden();
  }
  await page.getByRole("button", { name: "Delete group" }).click();
  await expect(async () => {
    const { top, height } = await box();
    expect(top + height).toBe(PHONE.height);
    expect(height).toBeLessThan(PHONE.height / 2);
  }).toPass({ timeout: 3000 });
});

for (const [name, path] of Object.entries({
  home: "groups/?demo=1",
  group: demo(),
  editor: demo({ new: true }),
  settings: "settings/?demo=1",
})) {
  test(`${name} has room for wider spacing of the text`, async ({
    app,
    page,
  }) => {
    await page.setViewportSize(NARROW);
    await app.open(path);
    await spacedText(page);
    expect(await tooWide(page)).toEqual([]);
  });
}

test("an expense can be added at 400 % zoom", async ({ app, page }) => {
  await page.setViewportSize(ZOOMED);
  await app.open(demo({ new: true }));
  // No number pad: it would cover the whole screen.
  await expect(page.getByRole("group", { name: "Number pad" })).toBeHidden();
  await app.typeAmount("48.60");
  await app.title.fill("Pizza");
  // All of it, but for the part of a pixel that fonts add to the height.
  await expect(app.save).toBeInViewport({ ratio: 0.99 });
  await app.save.click();
  await expect(app.entry("Pizza")).toContainText(money(4860));
});

test.describe("with a finger", () => {
  test.use({ viewport: PHONE, hasTouch: true, isMobile: true });

  for (const [name, path] of Object.entries({
    home: "groups/?demo=1",
    group: demo(),
    balances: demo({ view: "balances" }),
    entry: demo({ e: DEMO_ENTRY }),
    editor: demo({ new: true }),
    settings: "settings/?demo=1",
  })) {
    test(`everything in ${name} is large enough to hit`, async ({
      app,
      page,
    }) => {
      await app.open(path);
      await expect(
        page.getByRole("main").getByRole("button").first(),
      ).toBeVisible();
      const small = await page.evaluate(() => {
        const controls = [
          ...document.querySelectorAll(
            "a, button, input, select, textarea, summary",
          ),
        ]
          // What is seen counts: the label of a radio button or a tick, the button around the field for a photo.
          .map((control) =>
            control.matches("[type=file]")
              ? control.parentElement!
              : (control.closest("label") ??
                  (control instanceof HTMLInputElement &&
                    control.type === "checkbox" &&
                    control.labels?.[0])) ||
                control,
          )
          // A link inside of a sentence is as high as its line.
          .filter((control) => getComputedStyle(control).display !== "inline");
        return [...new Set(controls)]
          .filter((control) => control.checkVisibility())
          .filter((control) => !control.closest(".sr-only"))
          .map((control) => {
            const { width, height } = control.getBoundingClientRect();
            const name = control.getAttribute("aria-label");
            return { width, height, name: name ?? control.textContent };
          })
          .filter(({ width, height }) => width > 1 && height > 1)
          .filter(({ width, height }) => Math.min(width, height) < 43.5);
      });
      expect(small).toEqual([]);
    });
  }
});

test("an editor without its entry has a way back at the top", async ({
  device,
}) => {
  const app = await device({ viewport: PHONE });
  await app.open(demo({ e: "01JGDEM0E0000000000000ZZZZ", edit: true }));
  const back = app.press("Back");
  await expect(app.page.getByText("no longer here")).toBeVisible();
  const [bar, title] = [
    await back.boundingBox(),
    await app.heading.boundingBox(),
  ];
  expect(bar!.y + bar!.height).toBeLessThanOrEqual(title!.y);
});
