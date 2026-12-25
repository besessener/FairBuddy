import { expect, it } from "vitest";

import {
  extend,
  neighbour,
  NOTHING,
  type Selection,
  toggle,
  toggleAll,
  visible,
} from "./selection";

const rows = ["a", "b", "c", "d", "e"];
const of = (ids: string, anchor: string | null = null): Selection => ({
  view: "v",
  ids: [...ids],
  anchor,
});

it("adds and removes a row", () => {
  expect(toggle(of("a"), "c")).toEqual(of("ac", "c"));
  expect(toggle(of("ac"), "a")).toEqual(of("c", "a"));
});

it("selects a range in both directions and keeps the rest", () => {
  expect(extend(of("a", "b"), "d", rows)).toEqual(of("abcd", "d"));
  expect(extend(of("e", "d"), "b", rows)).toEqual(of("ebcd", "b"));
});

it("takes one row when there is no start", () => {
  expect(extend(of("a"), "c", rows)).toEqual(of("ac", "c"));
  expect(extend(of("a", "gone"), "c", rows)).toEqual(of("ac", "c"));
  expect(extend(of("a", "a"), "gone", rows).ids).toEqual(["a", "gone"]);
});

it("selects all, and none when all were selected", () => {
  expect(toggleAll(of("b", "b"), rows)).toEqual(of("abcde"));
  expect(toggleAll(of("abcde"), rows)).toEqual(of(""));
});

it("forgets everything when the filter changes, and rows that are gone", () => {
  const selection = of("ac", "a");
  expect(visible(selection, "v", rows)).toBe(selection);
  expect(visible(selection, "v", ["c", "d"])).toEqual(of("c", "a"));
  expect(visible(selection, "w", rows)).toEqual({ ...NOTHING, view: "w" });
  expect(NOTHING).toEqual({ view: "", ids: [], anchor: null });
});

it("goes to the next row that stays", () => {
  expect(neighbour(rows, ["b"])).toBe("c");
  expect(neighbour(rows, ["a", "c"])).toBe("d");
  expect(neighbour(rows, ["d", "e"])).toBe("c");
  expect(neighbour(rows, ["c", "e"])).toBe("d");
  expect(neighbour(rows, rows)).toBeNull();
});
