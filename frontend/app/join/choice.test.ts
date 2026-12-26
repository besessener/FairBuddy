import { expect, it } from "vitest";

import { likelyChoice, NEW } from "./choice";

const spots = [
  { id: "a", name: "Mia" },
  { id: "b", name: "Tom" },
  { id: "c", name: "tom " },
];

it.each([
  ["the spot in the link", spots, "b", "Mia", "b"],
  ["the spot with my name", spots, null, " mia", "a"],
  ["my name when the linked spot is taken", spots, "x", "Mia", "a"],
  ["nobody when the name is there twice", spots, null, "Tom", null],
  ["nobody when no name fits", spots, null, "Ada", null],
  ["nobody without a name", spots, null, undefined, null],
  ["somebody new without open spots", [], "a", "Mia", NEW],
])("%s", (_, open, linked, name, choice) => {
  expect(likelyChoice(open, linked, name)).toBe(choice);
});
