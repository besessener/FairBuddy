import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

const read = (file: string) => readFileSync(new URL(file, import.meta.url));
const css = read("./globals.css").toString();

type Tokens = Record<string, string>;
type Rgb = number[];

/** The tokens of all rules with exactly this selector, outside `prefers-contrast`. */
function tokensOf(selector: string): Tokens {
  const base = css.slice(0, css.indexOf("@media (prefers-contrast"));
  const rules = [...base.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, head]) =>
    head!
      .replace(/\/\*.*?\*\//gs, "")
      .split(",")
      .some((part) => part.trim() === selector),
  );
  const found = rules.flatMap(([, , body]) => [
    ...body!.matchAll(/--([\w-]+):\s*([^;]+);/g),
  ]);
  return Object.fromEntries(found.map(([, name, value]) => [name, value]));
}

function parse(value: string, tokens: Tokens): Rgb {
  const variable = /^var\(--([\w-]+)\)$/.exec(value);
  if (variable) return parse(tokens[variable[1]!]!, tokens);
  const mix = /^color-mix\(in srgb, (.+?) (\d+)%, (.+)\)$/.exec(value);
  if (mix) {
    return blend(
      parse(mix[1]!, tokens),
      parse(mix[3]!, tokens),
      Number(mix[2]) / 100,
    );
  }
  const hex = /^#([\da-f]{6})$/.exec(value);
  if (!hex) throw new Error(`not a color: ${value}`);
  return hex[1]!.match(/../g)!.map((part) => parseInt(part, 16));
}

const blend = (top: Rgb, below: Rgb, share: number): Rgb =>
  top.map((part, i) => part * share + below[i]! * (1 - share));

function luminance(color: Rgb): number {
  const [r, g, b] = color.map((part) => {
    const x = part / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrast(one: Rgb, other: Rgb): number {
  const [dark, light] = [luminance(one), luminance(other)].toSorted(
    (a, b) => a - b,
  );
  return (light! + 0.05) / (dark! + 0.05);
}

const ACCENTS = ["marigold", "lime", "rose", "mint", "sky", "lilac"];

const lookOf = (theme: string, accent = "marigold"): Tokens => ({
  ...tokensOf('[data-theme="light"]'),
  ...tokensOf(`[data-accent="${accent}"]`),
  ...(theme === "dark" && {
    ...tokensOf('[data-theme="dark"]'),
    ...tokensOf(`[data-theme="dark"][data-accent="${accent}"]`),
  }),
});
const ratio = (one: string, other: string, tokens: Tokens) =>
  contrast(parse(`var(--${one})`, tokens), parse(`var(--${other})`, tokens));

describe.each(["light", "dark"])("contrast in %s", (theme) => {
  const tokens = lookOf(theme);
  const everywhere = ["ground", "raised", "wash"];

  it.each(["ink", "muted", "plus", "error"])("reads %s", (text) => {
    for (const below of everywhere) {
      expect(ratio(text, below, tokens), below).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("reads the wordmark", () => {
    expect(ratio("wordmark", "ground", tokens)).toBeGreaterThanOrEqual(4.5);
  });

  it("shows the edges of controls", () => {
    for (const below of everywhere) {
      expect(ratio("edge", below, tokens), below).toBeGreaterThanOrEqual(3);
    }
  });

  it.each(ACCENTS)("reads text on the slab in %s", (accent) => {
    expect(ratio("on", "accent", lookOf(theme, accent))).toBeGreaterThanOrEqual(
      7,
    );
  });
});

it("has dark ink that reads on every face", () => {
  const faces = [
    ...css.matchAll(/@utility face-\w+ {\s*--face: (#[\da-f]{6})/g),
  ];
  expect(faces).toHaveLength(8);
  for (const [, fill] of faces) {
    const ink = parse("var(--on)", lookOf("light"));
    expect(contrast(parse(fill!, {}), ink)).toBeGreaterThanOrEqual(7);
  }
});

it("ships the font as published", () => {
  const file = "special-gothic/special-gothic-latin-wght-normal.woff2";
  const content = read(`./fonts/${file}`);
  expect(createHash("sha256").update(content).digest("hex")).toBe(
    "d68269304957e670170d16d991b453daf42e691ea718fbfb6cc56aa6ed7db5ef",
  );
});
