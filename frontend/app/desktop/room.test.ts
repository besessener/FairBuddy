import { describe, expect, it } from "vitest";

import type { Entry } from "../lib/client";
import { createFormat } from "../lib/i18n/format";
import { moneyRoom } from "./room";

const { money } = createFormat("en-US");
const entry = (amount: number, more: Partial<Entry> = {}) =>
  ({
    kind: "expense",
    amount,
    baseAmount: amount,
    currency: "EUR",
    paid: {},
    shares: {},
    ...more,
  }) as Entry;
const room = (entries: Entry[], currency = "EUR", totals: number[] = []) =>
  moneyRoom(entries, totals, { currency, me: "a" }, money).room;

describe("moneyRoom", () => {
  it("leaves the columns alone while the amounts are usual", () => {
    expect(room([])).toBe(0);
    expect(room([entry(1234), entry(1_234_567)])).toBe(0);
  });

  it("grows with the longest amount, wherever it stands", () => {
    const one = room([entry(123_456_789), entry(100)]);
    expect(one).toBeGreaterThan(0.5);
    expect(room([entry(100), entry(123_456_789)])).toBe(one);
    expect(room([entry(12_345_678_900)])).toBeGreaterThan(one);
  });

  it("knows that a currency without a sign takes more room", () => {
    const rupiah = { currency: "IDR" };
    // 128 pixels of text and 16 of padding, measured in the browser.
    const needed = room([entry(235_000_000, rupiah)], "IDR");
    expect(7 + needed).toBeGreaterThanOrEqual(144 / 16);
    expect(7 + needed).toBeLessThan(160 / 16);
    expect(
      room([entry(100, { ...rupiah, amount: 235_000_000 })]),
    ).toBeGreaterThan(0);
  });

  it("counts the sign of money back, my part and the total of a month", () => {
    const large = 112_345_678;
    const plain = room([entry(large)]);
    expect(room([entry(large, { kind: "refund" })])).toBeGreaterThan(plain);
    expect(room([entry(100, { paid: { a: large } })])).toBeGreaterThan(0);
    expect(room([entry(100, { shares: { a: large } })])).toBeGreaterThan(0);
    expect(room([entry(100, { paid: { b: large } })])).toBe(0);
    expect(room([entry(100)], "EUR", [large * 10])).toBeGreaterThan(0);
  });

  it("leaves room for the largest amount in a currency of its own", () => {
    const own = (entries: Entry[]) =>
      moneyRoom(entries, [], { currency: "EUR", me: "a" }, money).own;
    expect(own([entry(123_456_789)])).toBe(0);
    const dollars = own([entry(100, { currency: "USD", amount: 12_000 })]);
    // "$120.00" is 47 pixels wide, and the gap takes 8.
    expect(dollars).toBeGreaterThanOrEqual(55 / 16);
    expect(dollars).toBeLessThan(5);
    expect(
      own([
        entry(100, { currency: "USD", amount: 12_000 }),
        entry(100, { currency: "IDR", amount: 235_000_000 }),
      ]),
    ).toBeGreaterThan(dollars);
  });

  it("takes in a narrow list only what the amounts need", () => {
    const narrow = (amount: number) =>
      moneyRoom([entry(amount)], [], { currency: "EUR", me: "a" }, money)
        .narrow;
    expect(narrow(0)).toBe(6);
    expect(narrow(12_345)).toBe(6);
    // Six digits are wider than that, before the usual column has to grow.
    expect(narrow(1_234_567)).toBeGreaterThan(6);
    expect(narrow(1_234_567)).toBeLessThanOrEqual(7);
    expect(room([entry(1_234_567)])).toBe(0);
    expect(narrow(123_456_789)).toBeGreaterThan(7);
  });
});
