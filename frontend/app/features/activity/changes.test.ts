import { expect, it } from "vitest";

import type { Activity, ActivityChange } from "../../lib/client";
import { shownChanges, type Writer } from "./changes";

const write: Writer = {
  money: (amount, currency) => `${amount} ${currency}`,
  date: (date) => `day ${date}`,
  category: (category) => `cat ${category}`,
  color: (color) => `col ${color}`,
  kind: (kind) => `kind ${kind}`,
};
const show = (changes: ActivityChange[], currency: string | null = "USD") =>
  shownChanges(
    { changes, entry: currency ? { currency } : null } as Activity,
    write,
  );

it.each([
  ["amount", 4000, 4800, "4000 USD", "4800 USD"],
  ["title", "Diner", "Dinner", "Diner", "Dinner"],
  ["title", "", "Dinner", "–", "Dinner"],
  ["date", "2026-06-01", "2026-06-02", "day 2026-06-01", "day 2026-06-02"],
  ["category", "food", null, "cat food", "–"],
  ["color", "sky", "mint", "col sky", "col mint"],
  ["kind", "expense", "refund", "kind expense", "kind refund"],
] as const)("writes %s", (field, from, to, before, after) => {
  expect(show([{ field, from, to }])).toEqual([
    { field, values: { from: before, to: after } },
  ]);
});

it("only names what has no value", () => {
  expect(show([{ field: "note", from: null, to: null }])).toEqual([
    { field: "note", values: null },
  ]);
});

it("puts each amount in the currency it had", () => {
  const amount = { field: "amount", from: 40, to: 48 } as const;
  const currency = { field: "currency", from: "EUR", to: "USD" } as const;
  expect(show([amount, currency])).toEqual([
    { field: "amount", values: { from: "40 EUR", to: "48 USD" } },
  ]);
  expect(show([currency], null)).toEqual([
    { field: "currency", values: { from: "EUR", to: "USD" } },
  ]);
});

it("leaves to the sentence whether a payment arrived", () => {
  expect(show([{ field: "confirmed", from: false, to: null }])).toEqual([]);
});

it("leaves out what only a newer version has a text for", () => {
  const field = "tags" as ActivityChange["field"];
  const title = { field: "title", from: "Diner", to: "Dinner" } as const;
  expect(show([{ field, from: "a", to: "b" }, title])).toEqual([
    { field: "title", values: { from: "Diner", to: "Dinner" } },
  ]);
});
