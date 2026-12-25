import { expect, it } from "vitest";

import { ADA, group, member } from "../../lib/forms/fixtures.mjs";
import { countFilters, isSettled, rowsFor } from "./list";

it("counts what is set, a period once, the text not at all", () => {
  expect(countFilters({ q: "a" })).toBe(0);
  expect(countFilters({ cat: [], kind: [] })).toBe(0);
  expect(countFilters({ from: "2026-01-01", to: "2026-02-01" })).toBe(1);
  expect(countFilters({ to: "2026-02-01" })).toBe(1);
  expect(
    countFilters({ cat: ["food", "home"], by: ADA, kind: ["refund"] }),
  ).toBe(3);
});

it("makes room for the entry that was just saved", () => {
  const entries = [{ id: "1" }, { id: "2" }, { id: "3" }];
  expect(rowsFor(1, entries, "3")).toBe(3);
  expect(rowsFor(60, entries, "3")).toBe(60);
  expect(rowsFor(1, entries, null)).toBe(1);
});

it("is settled when everybody is even", () => {
  expect(isSettled(group())).toBe(true);
  expect(isSettled(group({ members: [member(ADA, { balance: 1 })] }))).toBe(
    false,
  );
});
