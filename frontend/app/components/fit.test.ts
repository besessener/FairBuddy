import { expect, it } from "vitest";

import { fitNumber } from "./fit";

/** The size in a place of so many pixels, as the browser works it out. */
function pixels(text: string, width: number, max?: number): number {
  const [, rem, cqi] = /^min\((.+)rem, (.+)cqi\)$/.exec(
    fitNumber(text, max).fontSize,
  )!;
  return Math.min(Number(rem) * 16, (Number(cqi) / 100) * width);
}

it("fills the width and never gets larger than allowed", () => {
  expect(pixels("5 €", 350)).toBe(100);
  expect(pixels("5 €", 350, 4)).toBe(64);
  expect(pixels("203,86 €", 350)).toBeGreaterThan(80);
  expect(pixels("203,86 €", 175)).toBeCloseTo(pixels("203,86 €", 350, 99) / 2);
});

it("sets long amounts smaller, but still large", () => {
  const sizes = ["203,86 €", "12.203,86 €", "IDR 2.350.000"].map((text) =>
    pixels(text, 288),
  );
  expect(sizes).toEqual(sizes.toSorted((a, b) => b - a));
  expect(sizes.at(-1)).toBeGreaterThan(40);
});

it("leaves room for a caret", () => {
  const size = (extra: number) =>
    Number(/([\d.]+)cqi/.exec(fitNumber("54.00", 6, extra).fontSize)![1]);
  expect(size(0.2)).toBeLessThan(size(0));
});

it("brings the first sign in line with the text above it", () => {
  const lead = (text: string) => fitNumber(text)["--lead"];
  // These two begin at their very edge.
  expect(lead("118,00 €")).toBe("0em");
  expect(lead("7 €")).toBe("0em");
  expect(lead("203,86 €")).toBe("-0.015em");
  expect(lead("€203.86")).toBe("-0.04em");
});
