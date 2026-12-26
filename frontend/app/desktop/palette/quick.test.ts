import { expect, it } from "vitest";

import type { Entry, Group, Member } from "../../lib/client";
import type { QuickAdd } from "../../lib/forms/quickAdd";
import { entryOf, presetOf } from "./quick";

const member = (id: string) =>
  ({ id, name: id, archived: false, balance: 0 }) as Member;
const A = "01JGDEM0MEMBER0000000000A0";
const B = "01JGDEM0MEMBER0000000000B0";
const group = {
  id: "01JGDEM0GR0VP0000000000000",
  currency: "EUR",
  me: A,
  members: [member(A), member(B)],
  defaultSplit: { mode: "shares", values: { [A]: 1, [B]: 3 } },
} as unknown as Group;
const quick: QuickAdd = {
  title: "Pizza",
  amount: "24,50",
  minor: 2450,
  currency: "EUR",
  date: null,
  payer: null,
  category: null,
  clear: true,
};
const now = { today: "2026-06-15", separator: "," } as const;

it("makes an expense with the defaults of the group", () => {
  const made = entryOf({ ...quick, payer: B }, group, [], now);
  expect(made!.id).toHaveLength(26);
  expect(made!.input).toMatchObject({
    kind: "expense",
    title: "Pizza",
    category: "food",
    date: "2026-06-15",
    amount: 2450,
    currency: "EUR",
    payers: { [B]: 2450 },
    split: { mode: "shares", values: { [A]: 1, [B]: 3 } },
  });
  expect(entryOf(quick, group, [], now)!.input.payers).toEqual({ [A]: 2450 });
});

it("keeps the day that was named", () => {
  const made = entryOf({ ...quick, date: "2026-06-05" }, group, [], now);
  expect(made!.input.date).toBe("2026-06-05");
});

it("leaves everything doubtful to the editor", () => {
  expect(entryOf({ ...quick, clear: false }, group, [], now)).toBeNull();
  const long = { ...quick, title: "x".repeat(81) };
  expect(entryOf(long, group, [], now)).toBeNull();
});

it("takes the named category, else what the group uses for this title", () => {
  expect(presetOf({ ...quick, category: "gifts" }, [])).toEqual({
    title: "Pizza",
    amount: "24,50",
    currency: "EUR",
    category: "gifts",
    categoryChosen: true,
  });
  const before = {
    kind: "expense",
    title: "Quux",
    category: "health",
    date: "2026-06-01",
  } as Entry;
  expect(presetOf({ ...quick, title: "Quux" }, [before])).toMatchObject({
    category: "health",
    categoryChosen: false,
  });
});
