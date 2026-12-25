import { describe, expect, it } from "vitest";

import {
  balanceOf,
  balanceRows,
  balancesOf,
  headlines,
  initials,
  sumTotals,
  totalsOf,
} from "./balances";
import type { Group, Member } from "./client";

const member = (id: string, balance: number, archived = false) =>
  ({ id, balance, archived }) as Member;
const group = (...members: Member[]) =>
  ({ members, me: "A", currency: "EUR" }) as Group;

describe("balanceRows", () => {
  it("starts with me, sorts by balance and measures against the largest", () => {
    const rows = balanceRows(
      group(
        member("A", -2000),
        member("B", 0),
        member("C", 4000),
        member("D", -1),
      ),
    );
    expect(rows.map((row) => [row.member.id, row.side, row.percent])).toEqual([
      ["A", "owe", 50],
      ["C", "back", 100],
      ["B", "none", 0],
      ["D", "owe", 3],
    ]);
  });

  it("keeps people who left only while something is open", () => {
    const rows = balanceRows(
      group(member("A", 0), member("B", 0, true), member("C", 5, true)),
    );
    expect(rows.map((row) => row.member.id)).toEqual(["A", "C"]);
  });

  it("does not change the group", () => {
    const { members } = group(member("B", 1), member("A", 2));
    balanceRows({ members, me: "A" });
    expect(members.map(({ id }) => id)).toEqual(["B", "A"]);
  });
});

describe("headlines", () => {
  const line = (back: number, owe: number) =>
    headlines([{ currency: "EUR", back, owe }])[0];

  it("says which way the money goes", () => {
    expect(line(500, 0)).toEqual({
      currency: "EUR",
      word: "getBack",
      amount: 500,
      both: null,
    });
    expect(line(0, 500)).toMatchObject({
      word: "owe",
      amount: 500,
      both: null,
    });
  });

  it("names both sides when there are two", () => {
    expect(line(500, 200)).toMatchObject({
      word: "getBack",
      amount: 300,
      both: { back: 500, owe: 200 },
    });
    expect(line(200, 500)).toMatchObject({ word: "owe", amount: 300 });
    expect(line(200, 200)).toMatchObject({
      word: "even",
      amount: 0,
      both: { back: 200, owe: 200 },
    });
  });

  it("keeps currencies apart and leaves out settled ones", () => {
    const lines = headlines([
      { currency: "EUR", back: 0, owe: 0 },
      { currency: "USD", back: 1, owe: 0 },
      { currency: "CZK", back: 0, owe: 1 },
    ]);
    expect(lines.map(({ currency }) => currency)).toEqual(["USD", "CZK"]);
  });
});

it("reads my totals from a group", () => {
  const mine = (balance: number) => totalsOf(group(member("A", balance)));
  expect(mine(300)).toEqual([{ currency: "EUR", back: 300, owe: 0 }]);
  expect(mine(-300)).toEqual([{ currency: "EUR", back: 0, owe: 300 }]);
});

it("collects the balances", () => {
  const members = group(member("A", 1), member("B", -1));
  expect(balancesOf(members)).toEqual({ A: 1, B: -1 });
});

it("finds the balance of a member", () => {
  const members = group(member("A", 1), member("B", -1));
  expect(balanceOf(members, "B")).toBe(-1);
  expect(balanceOf(members, "Z")).toBe(0);
});

it.each([
  ["Ada", "A"],
  [" mia  van berg ", "MB"],
  ["Ämilie Öz", "ÄÖ"],
  ["🦊 Ben", "🦊B"],
  ["", "•"],
])("writes the initials of %j", (name, text) => {
  expect(initials(name)).toBe(text);
});

it("adds up groups of the same currency only", () => {
  const of = (balance: number, currency = "EUR") =>
    ({ ...group(member("A", balance)), currency }) as Group;
  expect(sumTotals([of(5), of(-3), of(-4), of(7, "CZK"), of(0)])).toEqual([
    { currency: "EUR", back: 5, owe: 7 },
    { currency: "CZK", back: 7, owe: 0 },
  ]);
  expect(sumTotals([])).toEqual([]);
});
