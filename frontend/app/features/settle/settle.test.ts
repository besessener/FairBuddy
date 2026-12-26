import { describe, expect, it } from "vitest";

import type { Entry, Group, Member, PaymentDetails } from "../../lib/client";
import { validateEntry } from "../../lib/domain/entry";
import {
  affixes,
  firstMethod,
  halfOf,
  hasDetails,
  maySeeDetails,
  nextStep,
  noteOf,
  openAmount,
  payingMembers,
  paymentEntry,
  paypalLinkOf,
  samePayment,
  sentOf,
  spacedIban,
  wasJustChanged,
} from "./settle";

const member = (id: string, balance: number, more: Partial<Member> = {}) =>
  ({ id, balance, account: true, archived: false, ...more }) as Member;
const group = (...members: Member[]) => ({ me: "a", members }) as Group;
const pair = (payer: string, payee: string) => ({ payer, payee });

it("offers everybody who is still here", () => {
  const all = group(member("a", 0), member("b", 0, { archived: true }));
  expect(payingMembers(all).map(({ id }) => id)).toEqual(["a"]);
});

describe("openAmount", () => {
  const four = group(
    member("a", -5000),
    member("b", -1000),
    member("c", 4500),
    member("d", 1500),
  );

  it("is the suggested payment", () => {
    expect(openAmount(four, pair("a", "c"))).toBe(4500);
  });
  it("is what one can pay the other when that was not suggested", () => {
    expect(openAmount(four, pair("b", "c"))).toBe(1000);
    const other = group(
      member("a", -5000),
      member("b", -1000),
      member("c", 5000),
      member("d", 1000),
    );
    expect(openAmount(other, pair("a", "d"))).toBe(1000);
  });
  it("is nothing in the other direction", () => {
    expect(openAmount(four, pair("c", "a"))).toBe(0);
    expect(openAmount(four, pair("a", "b"))).toBe(0);
  });
});

it.each([
  [10, 5],
  [11, 6],
  [1, 1],
])("half of %i is %i", (amount, half) => {
  expect(halfOf(amount)).toBe(half);
});

describe("maySeeDetails", () => {
  const see = (mine: number, theirs: number, more?: Partial<Member>) =>
    maySeeDetails(
      group(member("a", mine), member("b", theirs, more)),
      pair("a", "b"),
    );

  it("when I owe somebody with an account who gets money back", () => {
    expect(see(-1, 1)).toBe(true);
  });
  it("else not", () => {
    expect(see(0, 1)).toBe(false);
    expect(see(-1, 0)).toBe(false);
    expect(see(-1, 1, { account: false })).toBe(false);
  });
  it("not for payments of others or to nobody", () => {
    const two = group(member("a", 1), member("b", -1));
    expect(maySeeDetails(two, pair("b", "a"))).toBe(false);
    expect(
      maySeeDetails(group(member("a", -1), member("b", 1)), pair("a", "x")),
    ).toBe(false);
  });
});

describe("ways to pay", () => {
  const none = { paypal: null, bank: null, other: null };
  const meta = { updatedAt: "2026-06-10T00:00:00Z", changed: false };
  const paypal = { handle: "AdaExample", ...meta };
  const bank = { name: "Ada", iban: "DE89370400440532013000", bic: null };
  const all: PaymentDetails = {
    paypal,
    bank: { ...bank, ...meta },
    other: { text: "Ask me", ...meta },
  };

  it("knows whether there are any", () => {
    expect(hasDetails(null)).toBe(false);
    expect(hasDetails(none)).toBe(false);
    expect(hasDetails({ ...none, paypal })).toBe(true);
    expect(hasDetails({ ...none, bank: all.bank })).toBe(true);
    expect(hasDetails({ ...none, other: all.other })).toBe(true);
  });
  it("starts with the easiest that works", () => {
    expect(firstMethod(all, 1000, "EUR")).toBe("paypal");
    expect(firstMethod(all, 1000, "XXX")).toBe("bank");
    expect(firstMethod({ ...all, paypal: null }, 1000, "EUR")).toBe("bank");
    expect(firstMethod({ ...none, other: all.other }, 1000, "EUR")).toBe(
      "other",
    );
    expect(firstMethod(none, 1000, "EUR")).toBe("cash");
    expect(firstMethod(null, 1000, "EUR")).toBe("cash");
  });
  it("warns for a week after a change", () => {
    const changed = { updatedAt: "2026-06-10T12:00:00Z", changed: true };
    expect(wasJustChanged(changed, "2026-06-10")).toBe(true);
    expect(wasJustChanged(changed, "2026-06-17")).toBe(true);
    expect(wasJustChanged(changed, "2026-06-18")).toBe(false);
    expect(wasJustChanged(meta, "2026-06-10")).toBe(false);
    expect(wasJustChanged(null, "2026-06-10")).toBe(false);
  });
});

describe("samePayment", () => {
  const paid = (more: Partial<Entry> = {}) =>
    ({
      kind: "payment",
      date: "2026-06-10",
      baseAmount: 500,
      paid: { a: 500 },
      shares: { b: 500 },
      ...more,
    }) as Entry;
  const find = (entry: Entry, today = "2026-06-10") =>
    samePayment([entry], pair("a", "b"), 500, today);

  it("finds one of the last seven days", () => {
    const entry = paid();
    expect(find(entry)).toBe(entry);
    expect(find(entry, "2026-06-17")).toBe(entry);
    expect(find(entry, "2026-06-18")).toBeNull();
  });
  it("only with the same people and amount", () => {
    expect(find(paid({ kind: "expense" }))).toBeNull();
    expect(find(paid({ baseAmount: 501 }))).toBeNull();
    expect(find(paid({ paid: { c: 500 } }))).toBeNull();
    expect(find(paid({ shares: { c: 500 } }))).toBeNull();
  });
});

it("makes an entry that passes every check", () => {
  const people = group(member("a", -500), member("b", 500));
  const entry = paymentEntry({
    id: "01JGDEM0ENTRY0000000000000",
    pair: pair("a", "b"),
    amount: 500,
    currency: "EUR",
    date: "2026-06-10",
    method: "bank",
  });
  expect(
    validateEntry(entry, { ...people, currency: "EUR" }, null, "2026-06-10"),
  ).toEqual([]);
  expect(entry).toEqual({
    id: "01JGDEM0ENTRY0000000000000",
    kind: "payment",
    title: "",
    category: null,
    note: "",
    date: "2026-06-10",
    amount: 500,
    currency: "EUR",
    rate: null,
    baseAmount: 500,
    payers: { a: 500 },
    split: { mode: "exact", values: { b: 500 } },
    method: "bank",
  });
});

it("groups an IBAN by four, without a space at the end", () => {
  expect(spacedIban("DE89370400440532013000")).toBe(
    "DE89 3704 0044 0532 0130 00",
  );
  expect(spacedIban("NO9386011117")).toBe("NO93 8601 1117");
});

it.each([
  ["€0.00", "€", ""],
  ["0,00 €", "", " €"],
  ["¥0", "¥", ""],
  ["CHF 1’000.50", "CHF ", ""],
  ["none", "", ""],
])("finds what surrounds the number in %s", (text, before, after) => {
  expect(affixes(text)).toEqual({ before, after });
});

describe("the note below the amount", () => {
  const note = (amount: number | null, more = {}) =>
    noteOf({ open: 1000, amount, hasChanged: false, gets: false, ...more });

  it("says what is left, or who would then owe what is too much", () => {
    expect(note(400)).toEqual({ key: "leftOpen", amount: 600 });
    expect(note(1200)).toEqual({ key: "tooMuch", amount: 200 });
    expect(note(1200, { gets: true })).toEqual({
      key: "tooMuchMe",
      amount: 200,
    });
  });
  it("is silent when it settles everything, and while nothing usable is typed", () => {
    expect(note(1000)).toBeNull();
    expect(note(null)).toBeNull();
  });
  it("says that nothing is open, or that something else is by now", () => {
    const nothing = { key: "nothingOpen", amount: 0 };
    expect(note(400, { open: 0 })).toEqual(nothing);
    expect(note(null, { open: 0 })).toEqual(nothing);
    expect(note(1000, { hasChanged: true })).toEqual({
      key: "changedOpen",
      amount: 1000,
    });
  });
});

it("asks later about the part that was entered, and how it was sent", () => {
  expect(sentOf({ id: "g" }, pair("a", "b"), 400, "bank")).toEqual({
    group: "g",
    payer: "a",
    payee: "b",
    amount: 400,
    method: "bank",
  });
});

describe("the way to PayPal", () => {
  const us = { me: "a", currency: "EUR" };
  const details = { paypal: { handle: "Mia" } } as PaymentDetails;
  const link = (
    who = pair("a", "b"),
    its: PaymentDetails | null = details,
    amount: number | null = 450,
    method: "paypal" | "bank" = "paypal",
  ) => paypalLinkOf(us, who, its, amount, method);

  it("asks for the part that was entered", () => {
    expect(link()).toBe("https://paypal.me/Mia/4.50EUR");
  });
  it("is only for me, with this method, a name and an amount", () => {
    expect(link(pair("b", "a"))).toBeNull();
    expect(link(pair("a", "b"), null)).toBeNull();
    expect(link(pair("a", "b"), { ...details, paypal: null })).toBeNull();
    expect(link(pair("a", "b"), details, null)).toBeNull();
    expect(link(pair("a", "b"), details, 450, "bank")).toBeNull();
  });
});

it.each([
  [true, "https://paypal.me/Mia/4.50EUR", "ask"],
  [true, null, "ask"],
  [false, "https://paypal.me/Mia/4.50EUR", "openPaypal"],
  [false, null, "save"],
])("asks first, then pays, then saves: %s, %s", (isAsking, link, step) => {
  expect(nextStep(isAsking, link)).toBe(step);
});
