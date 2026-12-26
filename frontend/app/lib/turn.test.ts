import { expect, test } from "vitest";
import type { Entry, Group, Member } from "./client";
import { whoseTurn } from "./turn";

const group = (balances: Record<string, number>, archived: string[] = []) =>
  ({
    members: Object.entries(balances).map(
      ([id, balance]) =>
        ({ id, balance, archived: archived.includes(id) }) as Member,
    ),
  }) as Group;
const paid = (id: string, date: string, kind = "expense") =>
  ({ kind, date, payers: { [id]: 1 } }) as unknown as Entry;
const three = [
  paid("A", "2026-06-03"),
  paid("B", "2026-06-02"),
  paid("B", "2026-06-01"),
];

test("the lowest balance pays next", () => {
  expect(whoseTurn(group({ A: 30, B: -10, C: -20 }), three)).toBe("C");
});

test("nobody, while there is little to go by or everything is settled", () => {
  expect(whoseTurn(group({ A: 30, B: -30 }), three.slice(1))).toBeNull();
  expect(
    whoseTurn(group({ A: 30, B: -30 }), [
      ...three.slice(1),
      paid("A", "2026-06-04", "payment"),
    ]),
  ).toBeNull();
  expect(whoseTurn(group({ A: 0, B: 0 }), three)).toBeNull();
  expect(whoseTurn(group({ A: 30, B: -30 }, ["B"]), three)).toBeNull();
});

test("between equal balances, who has not paid for longest", () => {
  expect(whoseTurn(group({ A: -5, B: -5, C: 10 }), three)).toBe("B");
  expect(whoseTurn(group({ A: -5, B: -5, D: -5, C: 15 }), three)).toBe("D");
  const early = [paid("A", "2026-05-01"), ...three];
  expect(whoseTurn(group({ A: -5, B: -5, C: 10 }), early)).toBe("B");
  expect(whoseTurn(group({ D: -5, E: -5, C: 10 }), three)).toBe("D");
});
