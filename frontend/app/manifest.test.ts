import { readFileSync } from "node:fs";

import { afterEach, beforeEach, expect, it, vi } from "vitest";

import manifest from "./manifest";

beforeEach(() => void vi.stubEnv("NEXT_PUBLIC_BASE_PATH", "/base"));
afterEach(() => void vi.unstubAllEnvs());

it("belongs to the base path", () => {
  const { id, scope, start_url, shortcuts } = manifest();
  expect({ id, scope, start_url }).toEqual({
    id: "/base/",
    scope: "/base/",
    start_url: "/base/groups/",
  });
  expect(shortcuts).toMatchObject([
    { name: "Add expense", url: "/base/groups/?new=1" },
  ]);
});

it("opens like an app, on the ground of the light theme", () => {
  expect(manifest()).toMatchObject({
    name: "FairBuddy",
    short_name: "FairBuddy",
    description: "Split expenses with friends.",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#ffffff",
    categories: ["finance", "lifestyle"],
  });
});

it("names pictures that exist, in the sizes it promises", () => {
  const { icons, shortcuts } = manifest();
  const all = [...icons!, ...shortcuts![0]!.icons!];
  expect(all).toHaveLength(4);
  for (const { src, sizes, type = "image/png" } of all) {
    expect(src).toMatch(/^\/base\/.+\.png$/);
    expect(type).toBe("image/png");
    const file = src.replace("/base", "../public");
    const png = readFileSync(new URL(file, import.meta.url));
    expect(sizes).toBe(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`);
  }
  expect(icons!.map(({ purpose }) => purpose)).toEqual([
    undefined,
    undefined,
    "maskable",
  ]);
});
