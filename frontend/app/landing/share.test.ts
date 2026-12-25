import { expect, it } from "vitest";

import { PIZZA, pizzaShare } from "./share";

it.each([
  [2, 2400, 0],
  [4, 1200, 0],
  [7, 685, 5],
  [9, 533, 3],
  [12, 400, 0],
])("splits the pizza between %i friends", (friends, each, extra) => {
  expect(pizzaShare(friends)).toEqual({ each, extra });
  expect(each * friends + extra).toBe(PIZZA);
});
