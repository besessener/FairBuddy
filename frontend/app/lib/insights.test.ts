import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Entry, Group } from "./client";
import { setClock } from "./clock";
import { insights } from "./insights";

const group = {
  me: "A",
  members: [{ id: "A" }, { id: "B" }, { id: "C" }],
} as Group;
let counter = 0;
const entry = (
  date: string,
  baseAmount: number,
  change: Partial<Entry> = {},
): Entry =>
  ({
    id: String(++counter).padStart(3, "0"),
    kind: "expense",
    category: "food",
    date,
    baseAmount,
    paid: { B: baseAmount },
    shares: { A: baseAmount / 2, B: baseAmount / 2 },
    ...change,
  }) as Entry;

const hotel = entry("2026-01-10", 10_000, {
  category: "lodging",
  paid: { A: 10_000 },
});
const pizza = entry("2026-01-12", 3000);
const deposit = entry("2026-04-02", 1000, {
  kind: "refund",
  category: "lodging",
  paid: { A: 1000 },
});
const rounds = entry("2026-04-02", 3000);
const payment = entry("2026-04-05", 5000, {
  kind: "payment",
  category: null,
  paid: { C: 5000 },
});
const all = [payment, rounds, deposit, pizza, hotel];

beforeEach(() => setClock(() => Date.UTC(2026, 3, 10, 12)));
afterEach(() => setClock(null));

test("counts what was spent", () => {
  expect(insights(all, group, {})).toEqual({
    spent: 15_000,
    share: 7500,
    paid: 9000,
    perDay: 181, // 83 days from 10 January to 2 April
    months: [
      { month: "2026-01", total: 13_000 },
      { month: "2026-02", total: 0 },
      { month: "2026-03", total: 0 },
      { month: "2026-04", total: 2000 },
    ],
    categories: [
      { category: "lodging", total: 9000 },
      { category: "food", total: 6000 },
    ],
    people: [
      { member: "A", paid: 9000, share: 7500 },
      { member: "B", paid: 6000, share: 7500 },
    ],
    largest: [hotel, rounds, pizza],
  });
});

test("nothing spent is nothing to show", () => {
  expect(insights([payment], group, {})).toEqual({
    spent: 0,
    share: 0,
    paid: 0,
    perDay: 0,
    months: [],
    categories: [],
    people: [],
    largest: [],
  });
});

test("only the range counts", () => {
  const january = insights(all, group, {
    from: "2026-01-01",
    to: "2026-01-31",
  });
  expect(january.spent).toBe(13_000);
  expect(january.perDay).toBe(419); // 31 days
  expect(january.months).toEqual([{ month: "2026-01", total: 13_000 }]);
});

describe("days", () => {
  const perDay = (range: { from?: string; to?: string }, ...entries: Entry[]) =>
    insights(entries, group, range).perDay;

  test("one day is one day", () => {
    expect(perDay({}, entry("2026-04-02", 3000))).toBe(3000);
  });

  test("days that are still to come do not count, unless something is planned", () => {
    const april = { from: "2026-04-01", to: "2026-04-30" };
    expect(perDay(april, entry("2026-04-02", 3000))).toBe(300);
    expect(perDay(april, entry("2026-04-15", 3000))).toBe(200);
    expect(perDay({ from: "2026-04-01" }, entry("2026-04-03", 3000))).toBe(
      1000,
    );
  });

  test("a range that has not begun counts as one day", () => {
    expect(perDay({ from: "2026-05-01", to: "2026-05-31" })).toBe(0);
  });
});

test("months go on over new year, and at most five expenses are the largest", () => {
  const many = [1, 2, 3, 4, 5, 6].map((amount) =>
    entry("2026-01-05", amount * 100),
  );
  const old = entry("2025-11-30", 600);
  const result = insights([...many, old], group, {});
  expect(result.months.map(({ month }) => month)).toEqual([
    "2025-11",
    "2025-12",
    "2026-01",
  ]);
  expect(result.largest).toEqual([many[5], old, many[4], many[3], many[2]]);
  const twins = [entry("2026-01-05", 700), entry("2026-01-05", 700)];
  expect(insights(twins, group, {}).largest).toEqual([twins[1], twins[0]]);
});

test("everyone who paid or used something is listed, who paid most first", () => {
  const taxi = entry("2026-01-05", 900, {
    paid: { C: 900 },
    shares: { A: 900 },
  });
  const { people } = insights([taxi, pizza], group, {});
  expect(people).toEqual([
    { member: "B", paid: 3000, share: 1500 },
    { member: "C", paid: 900, share: 0 },
    { member: "A", paid: 0, share: 2400 },
  ]);
});
