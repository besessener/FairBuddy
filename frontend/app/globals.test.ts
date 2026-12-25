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

const ACCENTS = ["marigold", "coral", "rose", "lilac", "sky", "mint"];
const looks = ["light", "dark"].flatMap((theme) =>
  ACCENTS.map((accent) => [theme, accent] as const),
);

describe.each(looks)("contrast in %s with %s", (theme, accent) => {
  const tokens: Tokens = {
    ...tokensOf('[data-theme="light"]'),
    ...tokensOf(`[data-accent="${accent}"]`),
    ...(theme === "dark" && {
      ...tokensOf('[data-theme="dark"]'),
      ...tokensOf(`[data-theme="dark"][data-accent="${accent}"]`),
    }),
  };
  const color = (name: string) => parse(`var(--${name})`, tokens);
  const between = (one: string, other: string) =>
    contrast(color(one), color(other));

  const everywhere = ["background", "card", "muted"];
  const texts = [
    "foreground",
    "muted-foreground",
    "positive",
    "negative",
    "accent-text",
  ];

  it.each([...texts, "destructive"])("reads %s", (text) => {
    for (const ground of everywhere) {
      expect(between(text, ground), ground).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each(texts)("reads %s on the soft accent", (text) => {
    expect(between(text, "accent-soft")).toBeGreaterThanOrEqual(4.5);
  });

  it("shows the edges of controls", () => {
    for (const ground of everywhere) {
      expect(between("control-border", ground), ground).toBeGreaterThanOrEqual(
        3,
      );
    }
  });

  it("reads text on fills", () => {
    expect(between("on-accent", "accent")).toBeGreaterThanOrEqual(4.5);
    expect(
      between("destructive-foreground", "destructive"),
    ).toBeGreaterThanOrEqual(4.5);
  });

  it("reads the wordmark on the header, whatever scrolls below", () => {
    const header = blend(color("background"), color("foreground"), 0.9);
    expect(contrast(color("wordmark"), header)).toBeGreaterThanOrEqual(4.5);
  });
});

it("has dark ink that reads on every tile", () => {
  const tiles = [
    ...css.matchAll(
      /@utility bg-tile-\w+ {\s*background-color: (#[\da-f]{6})/g,
    ),
  ];
  expect(tiles).toHaveLength(8);
  for (const [, fill] of tiles) {
    const ink = parse("#20241a", {});
    expect(contrast(parse(fill!, {}), ink)).toBeGreaterThanOrEqual(4.5);
  }
});

it.each([
  [
    "archivo/archivo-latin-wght-normal.woff2",
    "8f704806dbedeaaeca334b11ec348bc3ac3a439d6431544b3afb54f534ee4967",
  ],
  [
    "inter/inter-latin-wght-normal.woff2",
    "7607354f1c7c3affaa83d5efbc70b35528d5f4a9d2976f5537c21a5ffc9caa90",
  ],
  [
    "ibm-plex-mono/ibm-plex-mono-latin-500-normal.woff2",
    "6e618344335cc436ffd25deba4f4cb5a60ca6c3a4832e67f236ca43922f74eea",
  ],
])("ships %s as published", (file, hash) => {
  const content = read(`./fonts/${file}`);
  expect(createHash("sha256").update(content).digest("hex")).toBe(hash);
});
