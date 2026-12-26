import { describe, expect, it } from "vitest";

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
  effectOf,
  holdersOf,
  inputOf,
  partsOf,
  restOf,
  samePayers,
  stripOf,
} from "./entry";
import { payersOf, receiverOf, whoPaid } from "./words/people";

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

it("tells me alone from me with others", () => {
  const paid = (...ids: string[]) =>
    whoPaid({ payers: Object.fromEntries(ids.map((id) => [id, 1])) }, MIA);
  expect(paid(MIA)).toEqual({ who: "Me", first: MIA, others: 0 });
  expect(paid(ADA, MIA)).toEqual({ who: "Us", first: MIA, others: 1 });
  expect(paid(BEN, ADA)).toEqual({ who: "", first: ADA, others: 1 });
  expect(paid(BEN)).toEqual({ who: "", first: BEN, others: 0 });
});

it("says what an entry did to my balance", () => {
  const effect = (kind: "expense" | "refund", mine: number, share: number) => {
    const paid = { [MIA]: mine, [ADA]: 6000 - mine };
    const shares = { [MIA]: share, [BEN]: 6000 - share };
    return effectOf(entry({ kind, paid, shares }), MIA);
  };
  // I paid only a part of it, and still less than I had.
  const some = { amount: 1000, isGood: true };
  expect(effect("expense", 3000, 2000)).toEqual({ key: "lentByMe", ...some });
  expect(effect("refund", 1000, 2000)).toEqual({ key: "backToMe", ...some });
  const bad = { ...some, isGood: false };
  expect(effect("expense", 1000, 2000)).toEqual({ key: "lentToMe", ...bad });
  expect(effect("refund", 3000, 2000)).toEqual({ key: "backToOthers", ...bad });
  expect(effect("expense", 2000, 2000).key).toBe("effectNone");
  expect(effectOf(entry({ paid: {}, shares: {} }), MIA).key).toBe("effectNot");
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

describe("stripOf", () => {
  const strip = (
    shares: Record<string, number>,
    names: Record<string, string> = {},
  ) =>
    stripOf(shares, (id, share) => ({
      name: names[id] ?? id,
      amount: `€${(share / 100).toFixed(2)}`,
    }));

  it("stands side by side on every phone while there is room", () => {
    expect(strip({ Ada: 2786, Ben: 4425, Mia: 2786, Jonas: 1803 })).toBe(
      "narrow",
    );
    expect(strip({ Ada: 1000 })).toBe("narrow");
  });

  it("needs a wider place for five", () => {
    const five = { Ada: 2000, Ben: 2000, Mia: 2000, Jo: 2000, Li: 2000 };
    expect(strip(five)).toBe("wide");
    expect(strip({ ...five, Sven: 2000 })).toBeNull();
  });

  it("is a list when an amount does not fit", () => {
    const large = 1_220_386;
    expect(strip({ Ada: large, Ben: large })).toBe("narrow");
    expect(strip({ Ada: large, Ben: large, Mia: large })).toBe("narrow");
    expect(strip({ Ada: large, Ben: large, Mia: large, Jo: large })).toBeNull();
  });

  it("is a list when a name does not fit into its tile", () => {
    const names = { b: "Alexandra Oberhauser" };
    expect(strip({ a: 100, b: 9900 }, names)).toBe("narrow");
    expect(strip({ a: 5000, b: 5000 }, names)).toBeNull();
  });

  it("is a list when somebody has nothing, or nobody has a share", () => {
    expect(strip({ Ada: 1000, Ben: 0 })).toBeNull();
    expect(strip({ Ada: 1000, Ben: -5 })).toBeNull();
    expect(strip({})).toBeNull();
  });
});
