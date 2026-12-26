import { expect, it } from "vitest";

import { inField, modKey, shortcutOf } from "./keys";

const press = (key: string, more = {}) =>
  shortcutOf({
    key,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    repeat: false,
    isComposing: false,
    ...more,
  });

it.each([
  ["n", {}, "n"],
  ["N", {}, "n"],
  ["X", { shiftKey: true }, "shift+x"],
  ["k", { ctrlKey: true }, "mod+k"],
  ["k", { metaKey: true }, "mod+k"],
  ["Enter", { ctrlKey: true, shiftKey: true }, "mod+shift+enter"],
  ["Escape", {}, "escape"],
  ["/", { shiftKey: true }, "/"],
  ["?", { shiftKey: true }, "?"],
  ["1", {}, "1"],
])("names %s with %j", (key, more, name) => {
  expect(press(key, more)).toBe(name);
});

it("ignores composing and Alt", () => {
  expect(press("n", { isComposing: true })).toBeNull();
  expect(press("n", { altKey: true })).toBeNull();
});

it("repeats only what moves through a list", () => {
  expect(press("n", { repeat: true })).toBeNull();
  for (const key of ["j", "k", "ArrowUp", "ArrowDown"]) {
    expect(press(key, { repeat: true })).toBe(key.toLowerCase());
  }
});

it("knows whether somebody types", () => {
  const inside = { closest: (selector: string) => ({ selector }) };
  const outside = { closest: () => null };
  expect(inField(inside as unknown as Element)).toBe(true);
  expect(inField(outside as unknown as Element)).toBe(false);
  expect(inField({} as EventTarget)).toBe(false);
  expect(inField(null)).toBe(false);
});

it.each([
  ["MacIntel", "de", "\u2318"],
  ["iPhone", "en", "\u2318"],
  ["Win32", "en", "Ctrl"],
  ["Linux x86_64", "en", "Ctrl"],
  ["Win32", "de", "Strg"],
] as const)("names the command key on %s in %s", (platform, language, name) => {
  expect(modKey(platform, language)).toBe(name);
});
