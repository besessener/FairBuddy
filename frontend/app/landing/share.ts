import { allocate } from "../lib/domain/split";

export const PIZZA = 4800;

/** What each friend pays, and how many of them pay one cent more. */
export function pizzaShare(friends: number): { each: number; extra: number } {
  const members = Array.from({ length: friends }, (_, index) => [index, 1]);
  const shares = Object.values(allocate(PIZZA, Object.fromEntries(members), 0));
  const each = Math.min(...shares);
  return { each, extra: shares.filter((share) => share > each).length };
}
