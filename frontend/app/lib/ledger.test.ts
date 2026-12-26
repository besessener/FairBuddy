import { describe, expect, test } from "vitest";
import type { Entry, Group, Member } from "./client";
import { filterEntries, sortEntries, totals } from "./find";
import { byMonth, myEffect, sectionsOf, type Filters } from "./ledger";

const group = {
  me: "A",
  members: [
    { id: "A", name: "Ada" },
    { id: "B", name: "Ben" },
    { id: "M", name: "Mia" },
  ] as Member[],
} as Group;

const entry = (id: string, change: Partial<Entry> = {}): Entry =>
  ({
    id,
    kind: "expense",
    title: "",
    category: "food",
    note: "",
    date: "2026-06-15",
    baseAmount: 1000,
    payers: { A: 1000 },
    paid: { A: 1000 },
    shares: { A: 500, B: 500 },
    split: { mode: "equal", members: ["A", "B"] },
    ...change,
  }) as Entry;

const cafe = entry("5", {
  title: "Café am Markt",
  date: "2026-06-20",
  payers: { B: 1000 },
  note: "With Tom",
});
const tram = entry("4", {
  title: "Tram 10",
  category: "transport",
  date: "2026-06-10",
  baseAmount: 300,
});
const bill = entry("3", {
  title: "Tram 9",
  date: "2026-06-10",
  baseAmount: 5000,
  payers: { A: 1, M: 1 },
  split: {
    mode: "items",
    members: ["A"],
    items: [{ name: "Cheese", price: 5, units: {} }],
  },
});
const back = entry("2", {
  kind: "refund",
  title: "Deposit",
  date: "2026-05-31",
  baseAmount: 200,
});
const payment = entry("1", {
  kind: "payment",
  category: null,
  date: "2026-05-01",
  payers: { B: 1 },
  paid: { B: 1000 },
  shares: { A: 1000 },
  split: { mode: "exact", values: { A: 1000 } },
});
const all = [cafe, tram, bill, back, payment];

describe("filterEntries", () => {
  const found = (filters: Filters) =>
    filterEntries(all, filters, group, (category) =>
      category === "food" ? "Essen & Trinken" : "Verkehr",
    )
      .map(({ id }) => id)
      .join("");

  test.each<[string, Filters, string]>([
    ["nothing", {}, "54321"],
    ["an empty search", { q: "  ", cat: [], kind: [] }, "54321"],
    ["a word without its accent", { q: "CAFE" }, "5"],
    ["words in any order and place", { q: "tom café" }, "5"],
    ["words that never meet", { q: "café deposit" }, ""],
    ["two words of neighbouring fields as one", { q: "marktwith" }, ""],
    ["the name of the category", { q: "verkehr" }, "4"],
    ["an item", { q: "cheese" }, "3"],
    ["one of several who paid by name", { q: "mia" }, "3"],
    ["who paid, not who only took part", { q: "ben" }, "51"],
    ["who got a payment", { q: "ada" }, "4321"],
    ["a category", { cat: ["transport", "home"] }, "4"],
    ["who paid", { by: "B" }, "51"],
    ["one of several who paid", { by: "M" }, "3"],
    ["the first day", { from: "2026-06-10" }, "543"],
    ["the last day", { to: "2026-05-31" }, "21"],
    ["a kind", { kind: ["payment", "refund"] }, "21"],
    [
      "everything at once",
      {
        q: "tram",
        cat: ["food"],
        by: "A",
        from: "2026-06-01",
        to: "2026-06-30",
      },
      "3",
    ],
  ])("by %s", (_, filters, ids) => {
    expect(found(filters)).toBe(ids);
  });
});

test("rows are sorted by one column, equal ones newest first", () => {
  const order = (sort: Parameters<typeof sortEntries>[1]) =>
    sortEntries([payment, bill, cafe, back, tram], sort, group)
      .map(({ id }) => id)
      .join("");
  expect(order("-date")).toBe("54321");
  expect(order("date")).toBe("12345");
  expect(order("amount")).toBe("24513");
  expect(order("-amount")).toBe("35142");
  expect(order("title")).toBe("15234");
  expect(order("-title")).toBe("43251");
  expect(order("payer")).toBe("42351");
  expect(order("-payer")).toBe("51342");
});

test("rows of one day show what was added last first, whatever its id", () => {
  const at = (id: string, createdAt: string) => entry(id, { createdAt });
  const rows = [
    // A recurring expense has an id that is made from its day.
    at("0", "2026-06-15T12:00:00Z"),
    at("8", "2026-06-15T11:00:00Z"),
    at("9", "2026-06-15T11:00:00Z"),
  ];
  const order = (sort: Parameters<typeof sortEntries>[1]) =>
    sortEntries(rows, sort, group)
      .map(({ id }) => id)
      .join("");
  expect(order("-date")).toBe("098");
  expect(order("date")).toBe("890");
  expect(order("amount")).toBe("098");
});

test("months keep the order and count what was spent", () => {
  expect(byMonth(all)).toEqual([
    { month: "2026-06", total: 6300, entries: [cafe, tram, bill] },
    { month: "2026-05", total: -200, entries: [back, payment] },
  ]);
  expect(byMonth([])).toEqual([]);
});

test("totals leave out payments and take off money back", () => {
  expect(totals(all, "A")).toEqual({ spent: 6100, share: 1000, paid: 2000 });
  expect(totals(all, "B")).toEqual({ spent: 6100, share: 1000, paid: 0 });
  expect(totals([payment], "A")).toEqual({ spent: 0, share: 0, paid: 0 });
});

test("my effect is what I get back or owe", () => {
  expect(myEffect(cafe, "A")).toBe(500);
  expect(myEffect(cafe, "B")).toBe(-500);
  expect(myEffect(back, "A")).toBe(-500);
  expect(myEffect(payment, "A")).toBe(-1000);
  expect(myEffect(payment, "B")).toBe(1000);
  expect(myEffect(cafe, "M")).toBeNull();
  expect(myEffect(entry("6", { paid: { A: 5 }, shares: { A: 5 } }), "A")).toBe(
    0,
  );
});

test("sections are cut, and keep the total of the whole month", () => {
  const entries = [
    entry("1", { date: "2026-06-10", baseAmount: 100 }),
    entry("2", { date: "2026-06-01", baseAmount: 200 }),
    entry("3", { date: "2026-05-31", baseAmount: 400 }),
  ];
  const shown = (limit: number, sort: "-date" | "date" | "amount" = "-date") =>
    sectionsOf(entries, sort, limit).map(({ month, total, entries: rows }) => [
      month,
      total,
      rows.length,
    ]);
  expect(shown(9)).toEqual([
    ["2026-06", 300, 2],
    ["2026-05", 400, 1],
  ]);
  expect(shown(1, "date")).toEqual([["2026-06", 300, 1]]);
  expect(shown(2)).toEqual([["2026-06", 300, 2]]);
  expect(shown(2, "amount")).toEqual([[null, 0, 2]]);
  expect(sectionsOf([], "amount", 9)).toEqual([]);
});
