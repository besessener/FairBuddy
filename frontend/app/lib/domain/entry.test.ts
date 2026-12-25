import * as fc from "fast-check";
import { describe, expect, test } from "vitest";
import type { Entry, Member, NewEntry, Split } from "../client";
import { convert } from "./convert";
import {
  effect,
  entryInput,
  isDate,
  membersOf,
  sameEntry,
  validateEntry,
} from "./entry";
import { toBase32 } from "./ids";

const TODAY = "2026-06-15";
const dinner: NewEntry = {
  id: "01JGENTRY00000000000000001",
  kind: "expense",
  title: "Dinner",
  category: "food",
  note: "",
  date: TODAY,
  amount: 1000,
  currency: "EUR",
  rate: null,
  baseAmount: 1000,
  payers: { A: 1000 },
  split: { mode: "equal", members: ["A", "B"] },
  method: null,
};
const group = {
  currency: "EUR",
  members: ["A", "B", "C", "D"].map(
    (id) => ({ id, archived: id === "D" }) as Member,
  ),
};
const problems = (change: Partial<NewEntry>, stored: NewEntry | null = null) =>
  validateEntry({ ...dinner, ...change }, group, stored as Entry | null, TODAY);

describe("effect", () => {
  const people = fc.uniqueArray(fc.constantFrom("A", "B", "C", "D", "E"), {
    minLength: 1,
  });
  const entries = fc
    .record({
      seed: fc.nat(1023),
      amount: fc.integer({ min: 1, max: 1_000_000 }),
      members: people,
      payer: people,
    })
    .map(({ seed, amount, members, payer }) => ({
      ...dinner,
      id: `01JGENTRY000000000000000${toBase32(BigInt(seed), 2)}`,
      baseAmount: amount,
      payers: Object.fromEntries(payer.map((id, index) => [id, index + 1])),
      split: { mode: "equal", members } as Split,
    }));

  test("balances always add up to 0, and money back undoes the same expense", async () => {
    await fc.assert(
      fc.property(entries, (entry) => {
        const { deltas } = effect(entry);
        const back = effect({ ...entry, kind: "refund" }).deltas;
        expect(Object.values(deltas).reduce((a, b) => a + b, 0)).toBe(0);
        expect(Object.values(deltas)).not.toContain(0);
        expect(back).toEqual(
          Object.fromEntries(
            Object.entries(deltas).map(([id, delta]) => [id, -delta]),
          ),
        );
      }),
    );
  });
});

test("everyone an entry names is listed once", () => {
  expect(membersOf(dinner)).toEqual(["A", "B"]);
  expect(
    membersOf({
      payers: { C: 1 },
      split: { mode: "exact", values: { A: 0, C: 1 } },
    }),
  ).toEqual(["C", "A"]);
});

test.each([
  ["2026-02-28", true],
  ["2028-02-29", true],
  ["2026-02-29", false],
  ["2026-13-01", false],
  ["2026-6-15", false],
  ["2026-06-15T00:00", false],
  [" 2026-06-15", false],
  ["", false],
])("%j is a date: %s", (text, expected) => {
  expect(isDate(text)).toBe(expected);
});

describe("validateEntry", () => {
  test("accepts an entry that fits", () => {
    expect(problems({})).toEqual([]);
    expect(
      problems({ title: "", note: "two\nlines", date: "2000-01-01" }),
    ).toEqual([]);
    expect(problems({ date: "2027-06-16" })).toEqual([]);
  });

  test("checks each field by itself first and names them all", () => {
    expect(
      problems({
        amount: 0,
        currency: "XXX",
        date: "2027-06-17",
        title: "x".repeat(81),
        note: "a\tb",
        payers: {},
      }),
    ).toEqual([
      { path: "amount", code: "range" },
      { path: "currency", code: "format" },
      { path: "date", code: "range" },
      { path: "title", code: "length" },
      { path: "note", code: "characters" },
    ]);
    expect(problems({ baseAmount: 0 })).toEqual([
      { path: "baseAmount", code: "range" },
    ]);
    expect(problems({ amount: 0.5 })).toEqual([
      { path: "amount", code: "range" },
    ]);
    expect(problems({ date: "1999-12-31" })).toEqual([
      { path: "date", code: "range" },
    ]);
    expect(problems({ date: "15.06.2026" })).toEqual([
      { path: "date", code: "format" },
    ]);
  });

  test("names the item whose name is wrong", () => {
    const items = ["Pizza", "a\nb"].map((name) => ({
      name,
      price: 500,
      units: {},
    }));
    expect(
      problems({ split: { mode: "items", members: ["A"], items } }),
    ).toEqual([{ path: "split.items.1.name", code: "characters" }]);
    expect(
      problems({
        split: { mode: "items", members: ["A"], items: items.slice(0, 1) },
      }),
    ).toEqual([]);
  });

  test("then checks what belongs together", () => {
    expect(
      problems({
        payers: { X: 999 },
        split: { mode: "shares", values: { A: 0, Y: 0 } },
        category: null,
        baseAmount: 900,
      }),
    ).toEqual([
      { path: "payers", code: "payer_sum" },
      { path: "split.values", code: "weight_sum" },
      { path: "payers", code: "unknown_member" },
      { path: "split.values", code: "unknown_member" },
      { path: "category", code: "payment_shape" },
      { path: "baseAmount", code: "conversion_mismatch" },
    ]);
    expect(problems({ method: "cash" })).toEqual([
      { path: "method", code: "payment_shape" },
    ]);
    expect(problems({ split: { mode: "equal", members: [] } })).toEqual([
      { path: "split.members", code: "required" },
    ]);
  });

  test("a payment goes from one person to another", () => {
    const payment = {
      kind: "payment",
      category: null,
      method: "cash",
      split: { mode: "exact", values: { B: 1000 } },
    } as const;
    expect(problems(payment)).toEqual([]);
    const wrong = [{ path: "split", code: "payment_shape" }];
    expect(problems({ ...payment, method: null })).toEqual(wrong);
    expect(problems({ ...payment, category: "food" })).toEqual(wrong);
    expect(
      problems({ ...payment, split: { mode: "exact", values: { A: 1000 } } }),
    ).toEqual(wrong);
  });

  test("at most 50 people pay", () => {
    const ids = Array.from({ length: 51 }, (_, index) => `P${index}`);
    const pay = (count: number) =>
      validateEntry(
        {
          ...dinner,
          amount: count,
          baseAmount: count,
          payers: Object.fromEntries(ids.slice(0, count).map((id) => [id, 1])),
          split: { mode: "equal", members: ["P0"] },
        },
        {
          currency: "EUR",
          members: ids.map((id) => ({ id, archived: false }) as Member),
        },
        null,
        TODAY,
      );
    expect(pay(50)).toEqual([]);
    expect(pay(51)).toEqual([{ path: "payers", code: "payer_sum" }]);
  });

  test("somebody archived may only stay where they were", () => {
    const split: Split = { mode: "equal", members: ["A", "D"] };
    expect(problems({ split })).toEqual([
      { path: "split.members", code: "archived_member" },
    ]);
    expect(problems({ split }, dinner)).toEqual([
      { path: "split.members", code: "archived_member" },
    ]);
    expect(problems({ split }, { ...dinner, split })).toEqual([]);
    expect(problems({ payers: { D: 1000 } })).toEqual([
      { path: "payers", code: "archived_member" },
    ]);
  });

  test("a foreign amount follows its rate, or is typed by hand", () => {
    const foreign = { currency: "USD", rate: "0.8533", baseAmount: 853 };
    expect(problems(foreign)).toEqual([]);
    expect(problems({ ...foreign, baseAmount: 854 })).toEqual([
      { path: "baseAmount", code: "conversion_mismatch" },
    ]);
    expect(problems({ ...foreign, rate: "0,8533" })).toEqual([
      { path: "baseAmount", code: "conversion_mismatch" },
    ]);
    expect(problems({ ...foreign, rate: null, baseAmount: 871 })).toEqual([]);
  });
});

test("converting there is exact, half up", () => {
  expect(convert(1, "0.5", "EUR", "EUR")).toBe(1);
  expect(convert(1, "0.499999999999", "EUR", "EUR")).toBe(0);
});

describe("sameEntry", () => {
  test("the order of keys and members says nothing", () => {
    const a = {
      ...dinner,
      payers: { A: 400, B: 600 },
      split: { mode: "exact", values: { A: 1, B: 999 } } as Split,
    };
    const b = {
      ...a,
      payers: { B: 600, A: 400 },
      split: { values: { B: 999, A: 1 }, mode: "exact" } as Split,
    };
    expect(sameEntry(a, b)).toBe(true);
    expect(
      sameEntry(dinner, {
        ...dinner,
        split: { mode: "equal", members: ["B", "A"] },
      }),
    ).toBe(true);
    expect(dinner.split).toEqual({ mode: "equal", members: ["A", "B"] });
  });

  test("the version does not matter, but every field a person edits does", () => {
    expect(
      sameEntry(dinner, {
        ...dinner,
        id: "other",
        version: 3,
      } as unknown as Entry),
    ).toBe(true);
    const changes: Partial<NewEntry>[] = [
      { kind: "refund" },
      { title: "Lunch" },
      { category: null },
      { note: "!" },
      { date: "2026-06-16" },
      { amount: 1 },
      { currency: "USD" },
      { rate: "1" },
      { baseAmount: 1 },
      { payers: { B: 1000 } },
      { split: { mode: "equal", members: ["A"] } },
      { method: "cash" },
    ];
    for (const change of changes)
      expect(sameEntry(dinner, { ...dinner, ...change })).toBe(false);
  });

  test("the order of items counts", () => {
    const items = [
      { name: "a", price: 1, units: {} },
      { name: "b", price: 2, units: {} },
    ];
    const bill = (list: typeof items): NewEntry => ({
      ...dinner,
      split: { mode: "items", members: ["A"], items: list },
    });
    expect(sameEntry(bill(items), bill([...items].reverse()))).toBe(false);
  });

  test("the input leaves out what the server adds", () => {
    const { id, ...input } = dinner;
    expect(id).toBeTruthy();
    expect(entryInput({ ...dinner, version: 1 } as unknown as Entry)).toEqual(
      input,
    );
  });
});
