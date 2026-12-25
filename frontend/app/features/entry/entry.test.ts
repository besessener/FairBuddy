import { expect, it } from "vitest";

import type { EntryInput, Item } from "../../lib/client";
import {
  ADA,
  BEN,
  entry,
  group,
  left,
  MIA,
} from "../../lib/forms/fixtures.mjs";
import {
  canBringBack,
  differences,
  holdersOf,
  inputOf,
  partsOf,
  restOf,
  samePayers,
} from "./entry";
import { payersOf, receiverOf } from "./words/people";

const items: Item[] = [
  { name: "Fish", price: 2000, units: { [ADA]: 2, [BEN]: 0 } },
  { name: "Rice", price: 800, units: {} },
];
const itemised = entry({ split: { mode: "items", members: [ADA], items } });

it("knows who paid and who got it", () => {
  expect(payersOf({ payers: { [MIA]: 1, [ADA]: 2 } })).toEqual([ADA, MIA]);
  expect(receiverOf({ shares: { [BEN]: 5 } })).toBe(BEN);
  expect(receiverOf({ shares: {} })).toBeUndefined();
});

it("lists parts in the order of the group, without zeros", () => {
  expect(partsOf({ [MIA]: 1, [BEN]: 0, [ADA]: -2 }, group())).toEqual([
    { id: ADA, amount: -2 },
    { id: MIA, amount: 1 },
  ]);
});

it("knows the tip and who had what", () => {
  expect(restOf(itemised)).toBe(200);
  expect(restOf(entry())).toBe(0);
  expect(holdersOf(items[0]!)).toEqual([{ id: ADA, units: 2 }]);
});

it("brings a version back while everybody in it is there", () => {
  const without = entry({ split: { mode: "equal", members: [ADA, MIA] } });
  expect(canBringBack(entry(), without, group())).toBe(true);
  expect(canBringBack(entry(), without, left())).toBe(false);
  // Ben has left, but the entry still names him.
  expect(canBringBack(entry(), entry(), left())).toBe(true);
});

it("keeps only what can be typed", () => {
  const input = inputOf(entry());
  expect(Object.keys(input).sort()).toEqual([
    ...["amount", "baseAmount", "category", "currency", "date", "kind"],
    ...["method", "note", "payers", "rate", "split", "title"],
  ]);
});

it("shows where two versions differ", () => {
  const write = (field: string, version: EntryInput) =>
    JSON.stringify(version[field as keyof EntryInput]);
  const fields = (theirs: EntryInput, mine: EntryInput) =>
    differences(theirs, mine, write).map(({ field }) => field);
  expect(fields(entry(), entry())).toEqual([]);
  expect(
    differences(entry({ title: "Lunch" }), entry({ title: "Fish" }), write),
  ).toEqual([{ field: "title", theirs: '"Lunch"', mine: '"Fish"' }]);
  // In the group's own currency the second amount says the same again.
  expect(fields(entry(), entry({ baseAmount: 1 }))).toEqual([]);
  expect(fields(entry({ rate: "2" }), entry({ baseAmount: 1 }))).toEqual([
    "baseAmount",
  ]);
  expect(fields(entry(), entry({ rate: "2", baseAmount: 1 }))).toEqual([
    "baseAmount",
  ]);
  expect(fields(entry(), entry({ currency: "CZK", baseAmount: 1 }))).toEqual([
    "baseAmount",
  ]);
  expect(
    fields(
      entry(),
      entry({
        ...{ kind: "refund", amount: 1, date: "2026-01-01", note: "x" },
        ...{ category: "gifts", split: { mode: "equal", members: [ADA] } },
      }),
    ),
  ).toEqual(["kind", "amount", "date", "category", "payers", "split", "note"]);
});

it("sees that the same people paid another amount", () => {
  const paid = (payers: Record<string, number>) => ({ payers });
  expect(
    samePayers(paid({ [ADA]: 1, [BEN]: 2 }), paid({ [BEN]: 5, [ADA]: 1 })),
  ).toBe(true);
  expect(samePayers(paid({ [ADA]: 1 }), paid({ [BEN]: 1 }))).toBe(false);
  expect(samePayers(null, paid({ [BEN]: 1 }))).toBe(false);
});
