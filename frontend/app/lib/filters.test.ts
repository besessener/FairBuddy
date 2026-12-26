import { describe, expect, it } from "vitest";

import { filtersOf, flip, isFiltered, payersIn } from "./filters";
import { ADA, BEN, entry, left, MIA } from "./forms/fixtures.mjs";

describe("filters of an address", () => {
  it("are only what is set", () => {
    expect(
      filtersOf({
        g: "G",
        e: "E",
        view: "insights",
        sort: "title",
        q: " pizza ",
        cat: ["food"],
        by: "A",
        from: "2026-01-01",
        to: "2026-01-31",
        kind: ["expense"],
      }),
    ).toStrictEqual({
      q: "pizza",
      cat: ["food"],
      by: "A",
      from: "2026-01-01",
      to: "2026-01-31",
      kind: ["expense"],
    });
    expect(filtersOf({ g: "G", q: "  ", cat: undefined })).toStrictEqual({});
  });

  it("tell whether something is filtered", () => {
    expect(isFiltered(filtersOf({ g: "G", e: "E" }))).toBe(false);
    expect(isFiltered({ q: "a" })).toBe(true);
  });
});

it("turns a choice on and off", () => {
  expect(flip(undefined, "a")).toEqual(["a"]);
  expect(flip(["a"], "b")).toEqual(["a", "b"]);
  expect(flip(["a", "b"], "a")).toEqual(["b"]);
  expect(flip(["a"], "a")).toBeUndefined();
});

it("offers payers who are here or have paid", () => {
  const ids = (entries: ReturnType<typeof entry>[]) =>
    payersIn(left(), entries).map(({ id }) => id);
  expect(ids([entry()])).toEqual([ADA, MIA]);
  expect(ids([entry({ payers: { [BEN]: 1 } })])).toEqual([ADA, BEN, MIA]);
});
