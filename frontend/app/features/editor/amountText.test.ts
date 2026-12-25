import { expect, it } from "vitest";

import { entry } from "../../lib/forms/fixtures.mjs";
import { createFormat } from "../../lib/i18n/format";
import {
  amountStep,
  findCurrencies,
  padKeys,
  recentCurrencies,
  symbolOf,
  typedAmount,
  typeKey,
} from "./amountText";
import { rhythm } from "./rhythm";
import { statusOf } from "./status";

it("shows the signs of the number pad for those of a keyboard", () => {
  expect(typedAmount("1*2/3-4+5")).toBe("1×2÷3−4+5");
});

it("sets long amounts smaller", () => {
  const steps = ["1234.56", "12345.67", "1234567.89", "12345678.90"];
  expect(steps.map((text) => amountStep("€", text))).toEqual([
    "xl",
    "lg",
    "lg",
    "md",
  ]);
  expect(amountStep("€", "1".repeat(14))).toBe("md");
  expect(amountStep("€", "1".repeat(15))).toBe("sm");
  expect(amountStep("CHF", "1234")).toBe("xl");
  expect(amountStep("CHF", "12345")).toBe("lg");
});

it("puts the symbol where the language has it", () => {
  const of = (language: "en" | "de", currency: string) =>
    symbolOf(createFormat(language), currency);
  expect(of("en", "EUR")).toEqual({ symbol: "€", isBefore: true });
  expect(of("de", "EUR")).toEqual({ symbol: "€", isBefore: false });
  expect(of("en", "JPY").symbol).toMatch(/¥/);
});

it("has 00 in place of a separator for currencies without decimals", () => {
  expect(padKeys("EUR", ",").join(" ")).toBe("7 8 9 ÷ 4 5 6 × 1 2 3 − , 0 ⌫ +");
  expect(padKeys("JPY", ",")[12]).toBe("00");
});

it("knows the four latest foreign currencies", () => {
  const codes = ["USD", "EUR", "CZK", "USD", "GBP", "CHF", "PLN"];
  const entries = codes.map((currency) => entry({ currency }));
  expect(recentCurrencies(entries, "EUR")).toEqual([
    "USD",
    "CZK",
    "GBP",
    "CHF",
  ]);
});

it("finds currencies by code and name", () => {
  const names: Record<string, string> = {
    AUD: "Australian dollar",
    USD: "US dollar",
    DKK: "Danish krone",
    DOP: "Dominican peso",
  };
  const find = (text: string) =>
    findCurrencies(Object.keys(names), text, (code) => names[code]!);
  expect(find(" D")).toEqual(["DKK", "DOP", "USD", "AUD"]);
  // The common ones first, or the dollar would be the 21st.
  expect(find("dollar")).toEqual(["USD", "AUD"]);
  expect(find("usd")).toEqual(["USD"]);
  expect(find("x")).toEqual([]);
});

it("types at the caret", () => {
  const type = (text: string, start: number, end: number, key: string) =>
    typeKey(text, { start, end }, key, "EUR", ".");
  expect(type("12", 2, 2, "3")).toEqual({ text: "123", caret: 3 });
  expect(type("12", 1, 1, "3")).toEqual({ text: "132", caret: 2 });
  expect(type("12", 2, 2, "⌫")).toEqual({ text: "1", caret: 1 });
  expect(type("1234", 1, 3, "⌫")).toEqual({ text: "14", caret: 1 });
  expect(type("60.00", 0, 5, "7")).toEqual({ text: "7", caret: 1 });
  expect(type("60.00", 0, 5, "+")).toEqual({ text: "60.00+", caret: 6 });
  expect(type("1.25", 4, 4, "5")).toBeNull();
  // The cents behind the caret would get a third digit.
  expect(type("1.25", 3, 3, "5")).toBeNull();
});

it("says when something repeats", () => {
  expect(rhythm("week", "2026-06-15", "en")).toEqual({
    key: "everyWeek",
    values: { day: "Monday", date: "June 15" },
  });
  expect(rhythm("week", "2026-06-15", "de").values.day).toBe("Montag");
  expect(rhythm("year", "2026-12-24", "de")).toEqual({
    key: "everyYear",
    values: { day: "", date: "24. Dezember" },
  });
  const day = (date: string, language: "en" | "de" = "en") => {
    const { key, values } = rhythm("month", date, language);
    return `${key} ${values.day}`;
  };
  expect(day("2026-06-01")).toBe("everyMonth 1st");
  expect(day("2026-06-02")).toBe("everyMonth 2nd");
  expect(day("2026-06-23")).toBe("everyMonth 23rd");
  expect(day("2026-06-28")).toBe("everyMonth 28th");
  expect(day("2026-06-29")).toBe("everyMonthLast 29th");
  expect(day("2026-07-31", "de")).toBe("everyMonthLast 31.");
});

it("says how far a split is from adding up", () => {
  expect(statusOf("exact", 0)).toEqual({
    word: "fits",
    amount: 0,
    isPercent: false,
  });
  expect(statusOf("exact", 5)).toEqual({
    word: "left",
    amount: 5,
    isPercent: false,
  });
  expect(statusOf("percent", -5)).toEqual({
    word: "over",
    amount: 5,
    isPercent: true,
  });
});
