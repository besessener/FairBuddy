import type { Page } from "@playwright/test";

/** What looks different here than the same kind of thing on every other screen, see "Look" in docs/decisions.md. */
export const oddities = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const found: string[] = [];
    const px = (value: string) => Math.round(parseFloat(value) * 10) / 10;
    const isPhone = innerWidth < 768;
    const isMouse = matchMedia("(pointer: fine)").matches;
    const all = (selector: string) =>
      [...document.querySelectorAll<HTMLElement>(selector)].filter(
        (element) =>
          element.checkVisibility({ visibilityProperty: true }) &&
          !element.closest(".sr-only"),
      );
    const say = (element: Element, what: string) =>
      found.push(`${element.textContent!.trim().slice(0, 40)}: ${what}`);
    const is = (element: Element, what: string, is: number, ...of: number[]) =>
      of.some((value) => Math.abs(value - is) < 1) ||
      say(element, `${what} is ${is}, not ${of.join(" or ")}`);

    const error = document.createElement("i");
    error.className = "text-error";
    document.body.append(error);
    const red = getComputedStyle(error).color;
    error.remove();

    for (const dialog of all("dialog[open]")) {
      const title = dialog.querySelector("h2");
      if (title?.checkVisibility())
        is(
          title,
          "title of a dialog",
          px(getComputedStyle(title).fontSize),
          22,
        );
    }
    for (const title of all("h1")) {
      // The start page for visitors is a poster.
      if (document.querySelector("nav, .outer"))
        is(title, "title", px(getComputedStyle(title).fontSize), 22, 28);
    }
    for (const slab of all(".slab")) {
      const { left, width, height } = slab.getBoundingClientRect();
      const words = getComputedStyle(slab);
      is(slab, "size of the words", px(words.fontSize), 18);
      if (isPhone) {
        is(slab, "left edge of a slab", left, 0);
        is(slab, "width of a slab", width, document.body.clientWidth);
      }
      // One line of words, not an amount.
      if (height < 60) is(slab, "height of a slab", height, isPhone ? 56 : 48);
      const icon = slab.querySelector(":scope > svg");
      if (icon?.checkVisibility())
        is(slab, "icon of a slab", icon.clientWidth, 24);
    }
    for (const [name, d, size] of [
      ["arrow of a row", "M9 6l6 6-6 6", 20],
      ["arrow of a value", "M6 9l6 6 6-6", 16],
    ] as const)
      for (const path of all(`path[d="${d}"]`)) {
        const row = path.closest("a, button, summary, div")!;
        // There it is a button of its own, for the next one.
        if (!row.matches(".icon-button"))
          is(row, name, path.parentElement!.clientWidth, size);
      }
    for (const item of all("[role=menuitem]"))
      is(item, "height of an entry", item.clientHeight, isMouse ? 36 : 48);
    for (const button of all("button:not([aria-disabled=true]), a"))
      if (
        /^(Delete|Remove|Leave)\b/.test(button.textContent!.trim()) &&
        getComputedStyle(button).color !== red
      )
        say(button, "it deletes, but is not red");
    for (const [name, isLeft] of [
      ["Back", true],
      ["Close", false],
    ] as const)
      for (const button of all(`.icon-button[aria-label="${name}"]`)) {
        const box = button.getBoundingClientRect();
        const frame = (
          button.closest("dialog, [data-panel]") ?? document.body
        ).getBoundingClientRect();
        const middle = frame.left + frame.width / 2;
        if (box.left < middle !== isLeft)
          say(button, `"${name}" is on the wrong side`);
      }
    for (const element of all("body *")) {
      const corner = getComputedStyle(element).borderRadius;
      if (!/^([034]px ?)+$/.test(corner))
        say(element, `its corners are ${corner}`);
    }
    return [...new Set(found)];
  });
