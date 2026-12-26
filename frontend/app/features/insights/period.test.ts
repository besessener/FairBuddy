import { expect, it } from "vitest";

import { barLength, monthRange, periodRange, shareOf } from "./period";

it("knows how long a month is", () => {
  expect(monthRange("2026-06")).toEqual({
    from: "2026-06-01",
    to: "2026-06-30",
  });
  expect(monthRange("2028-02").to).toBe("2028-02-29");
  expect(monthRange("2026-12").to).toBe("2026-12-31");
});

it.each([
  ["all", {}],
  ["month", { from: "2026-01-01", to: "2026-01-31" }],
  ["last", { from: "2025-12-01", to: "2025-12-31" }],
  ["year", { from: "2026-01-01", to: "2026-12-31" }],
] as const)("%s", (period, range) => {
  expect(periodRange(period, "2026-01-31")).toEqual(range);
});

it("measures bars against the longest", () => {
  expect(barLength(50, [200, 50])).toBe(25);
  expect(barLength(200, [200, 50])).toBe(100);
  expect(barLength(1, [100_000, 1])).toBe(1);
  expect(barLength(0, [200, 0])).toBe(0);
  expect(barLength(-10, [-10])).toBe(0);
});

it("tells the part of the whole in whole percent", () => {
  expect(shareOf(1, 3)).toBe(33);
  expect(shareOf(3, 3)).toBe(100);
  expect(shareOf(-1, 3)).toBeNull();
  expect(shareOf(0, 3)).toBeNull();
  expect(shareOf(1, 0)).toBeNull();
  expect(shareOf(1, -2)).toBeNull();
});
