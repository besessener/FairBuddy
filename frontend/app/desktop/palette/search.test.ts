import { expect, it } from "vitest";

import { best, move, rank } from "./search";

it.each([
  ["piz", "Pizza Napoli", 0],
  ["NAP", "Pizza Napoli", 1],
  ["zza", "Pizza Napoli", 2],
  ["cafe", "Café Central", 0],
  [" pizza n ", "Pizza Napoli", 0],
  ["", "Anything", 0],
  ["sushi", "Pizza Napoli", null],
] as const)("ranks %j in %j", (query, text, result) =>
  expect(rank(query, text)).toBe(result),
);

it("puts the best first and keeps the order of equal ones", () => {
  const items = ["Old bar", "Lumbar", "Bar one", "Bar two", "Tea"];
  const find = (limit?: number) => best("bar", items, (item) => item, limit);
  expect(find()).toEqual(["Bar one", "Bar two", "Old bar", "Lumbar"]);
  expect(find(2)).toEqual(["Bar one", "Bar two"]);
});

it("moves around the ends", () => {
  expect(move(0, "ArrowDown", 3)).toBe(1);
  expect(move(2, "ArrowDown", 3)).toBe(0);
  expect(move(0, "ArrowUp", 3)).toBe(2);
  expect(move(2, "ArrowUp", 3)).toBe(1);
  expect(move(1, "PageDown", 3)).toBe(2);
  expect(move(1, "PageUp", 3)).toBe(0);
  expect(move(1, "Home", 3)).toBeNull();
  expect(move(0, "ArrowDown", 0)).toBeNull();
});
