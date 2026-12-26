import * as fc from "fast-check";
import { describe, expect, test } from "vitest";
import { exponentOf, toDecimal } from "../domain/currencies";
import { parseAmount, parsePercent, pressKey } from "./amount";

const minor = (text: string, currency = "EUR") => {
  const result = parseAmount(text, currency);
  return "minor" in result ? result.minor : result.error;
};

describe("parseAmount", () => {
  test.each([
    ["12", 1200],
    ["12,5", 1250],
    ["12.50", 1250],
    ["0,05", 5],
    [".5", 50],
    ["5.", 500],
    ["1.234,56", 123456],
    ["1,234.56", 123456],
    ["1.234.567", 123456700],
    ["1.234.567,8", 123456780],
    ["1 234,50", 123450],
    ["1'234.50", 123450],
    ["1’234.50", 123450],
    ["1.234", 123400],
    ["1,234", 123400],
    ["999,999", 99999900],
    ["0.234", 23],
    ["0.235", 24],
    ["1234.567", 123457],
    ["12.3456", 1235],
    [",125", 13],
    ["007", 700],
    ["1.005", 100500],
    ["1.0049", 100],
  ])("%j is %i cents", (text, cents) => {
    expect(parseAmount(text, "EUR")).toEqual({
      minor: cents,
      calculated: false,
    });
  });

  test("decimals follow the currency", () => {
    expect(minor("1.234", "KWD")).toBe(1234);
    expect(minor("1.234", "JPY")).toBe(1234);
    expect(minor("1.5", "JPY")).toBe(2);
    expect(minor("1,234.567", "KWD")).toBe(1234567);
    expect(minor("1.234.567", "KWD")).toBe(1234567000);
  });

  test.each([
    "€12.50",
    "12,50 €",
    "EUR 12.50",
    "12.50eur",
    "US$12.50",
    "R$ 12,50",
    "12,50 kr.",
    "12,50 zł",
    "12,50 Kč",
    "12,50 Ft",
    "£12.50",
    "₺12,50",
  ])("the currency in %j does not matter", (text) => {
    expect(parseAmount(text, "EUR")).toEqual({
      minor: 1250,
      calculated: false,
    });
  });

  test.each([
    ["12,50+3", 1550],
    ["10 − 2.5 - 1", 650],
    ["2+3×4", 1400],
    ["2*3+4", 1000],
    ["10÷4", 250],
    ["10/3×3", 1000],
    ["10/3", 333],
    ["20/3", 667],
    ["100-10/4*2-1", 9400],
    ["1.234,50+1", 123550],
    ["12+3+", 1500],
    ["1÷3+1÷3+1÷3", 100],
    ["0+5", 500],
    ["0×5+1", 100],
  ])("%j is %i cents", (text, cents) => {
    expect(parseAmount(text, "EUR")).toEqual({
      minor: cents,
      calculated: true,
    });
  });

  test("an operator at the end is not a calculation yet", () => {
    expect(parseAmount("12+", "EUR")).toEqual({
      minor: 1200,
      calculated: false,
    });
  });

  test("nothing is empty", () => {
    for (const text of ["", "  ", "€", "EUR"])
      expect(minor(text)).toBe("empty");
  });

  test.each([
    "abc",
    "12a",
    "ABC 12",
    "-5",
    "+",
    "5++3",
    "5+-3",
    "12++",
    "×3",
    ".",
    ",",
    "1,,2",
    "1.2.3",
    "12.34.567",
    "1234.567.890",
    "1.2345.678",
    "1,23.45,6",
    "1.23,4",
    "1,2345.6",
    ".234.567",
    "1.234,56,7",
    "(1+2)",
    "1e5",
    "٣",
    "5..",
    "+5",
  ])("%j is no amount", (text) => {
    expect(minor(text)).toBe("syntax");
  });

  test("0, less, too much and dividing by 0 are out of range", () => {
    for (const text of [
      "0",
      "0,00",
      "0.004",
      "3-3",
      "3-5",
      "5/0",
      "5/0+1",
      "1+5/0",
      "0/0",
      "1000000000,01",
    ]) {
      expect(minor(text)).toBe("range");
    }
    expect(minor("1000000000")).toBe(100_000_000_000);
    expect(minor("0.005")).toBe(1);
  });

  test("reads every amount back that is written with decimals", async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 100_000_000_000 }),
        fc.constantFrom("EUR", "JPY", "KWD"),
        fc.boolean(),
        (amount, currency, comma) => {
          const [whole = "", decimals] = toDecimal(
            amount,
            exponentOf(currency),
          ).split(".");
          const [point, group] = comma ? [",", "."] : [".", ","];
          const tail = decimals === undefined ? "" : point + decimals;
          expect(minor(whole + tail, currency)).toBe(amount);
          const grouped = whole.replace(/\B(?=(\d{3})+$)/g, group);
          if (currency !== "KWD" || grouped !== whole)
            expect(minor(grouped + tail, currency)).toBe(amount);
        },
      ),
    );
  });

  test("never fails on other text", async () => {
    await fc.assert(
      fc.property(
        fc.string({ unit: fc.constantFrom(..."0123456789.,+-×÷ €x") }),
        (text) => {
          const result = parseAmount(text, "EUR");
          if ("minor" in result)
            expect(Number.isSafeInteger(result.minor) && result.minor > 0).toBe(
              true,
            );
        },
      ),
    );
  });
});

test.each([
  ["50", 5000],
  ["33,33", 3333],
  ["33.335 %", 3334],
  [".5", 50],
  ["5.", 500],
  ["0", 0],
  ["100", 10000],
  ["100.004", 10000],
  ["100,01", null],
  ["", null],
  [".", null],
  ["-1", null],
  ["1.2.3", null],
  ["a5", null],
  ["5a", null],
])("%j percent are %j basis points", (text, points) => {
  expect(parsePercent(text)).toBe(points);
});

describe("pressKey", () => {
  const type = (keys: string, currency = "EUR", separator: "." | "," = ",") =>
    keys
      .split(" ")
      .reduce(
        (text, key) => pressKey(text, key, currency, separator) ?? text,
        "",
      );

  test.each([
    ["1 2 , 5 0", "12,50"],
    ["1 2 . 5", "12,5"],
    [", 5", "0,5"],
    ["0 5", "5"],
    ["0 0", "0"],
    ["0 , 0 5", "0,05"],
    ["1 , 2 , 3", "1,23"],
    ["1 , 2 3 4", "1,23"],
    ["1 2 3 4 5 6 7 8 9 0", "123456789"],
    ["1 + 2 , 5 × 3", "1+2,5×3"],
    ["1 , + 2", "1+2"],
    ["1 + ×", "1×"],
    ["+ 1", "1"],
    ["1 + , 5", "1+0,5"],
    ["1 + 0 7", "1+7"],
    ["1 , 5 + 1 , 5 0 0", "1,5+1,50"],
    ["1 2 ⌫ 3", "13"],
  ])("%s gives %s", (keys, text) => {
    expect(type(keys)).toBe(text);
  });

  test("follows the currency and the language", () => {
    expect(type("1 , 5", "JPY")).toBe("15");
    expect(type("1 00 00", "JPY")).toBe("10000");
    expect(type("1 , 2 3 4 5", "KWD", ".")).toBe("1.234");
    expect(type("1 , 2 00", "KWD")).toBe("1,200");
    expect(type("1 , 2 00")).toBe("1,2");
  });

  test("a key that changes nothing is rejected", () => {
    const rejected: [string, string][] = [
      ["", "⌫"],
      ["", "+"],
      ["0", "0"],
      ["0", "00"],
      ["123456789", "1"],
      ["12345678", "00"],
      ["1,23", "4"],
      ["1,2", ","],
      ["1+0,55", "5"],
    ];
    for (const [text, key] of rejected)
      expect(pressKey(text, key, "EUR", ",")).toBeNull();
    expect(pressKey("1", ",", "JPY", ",")).toBeNull();
    expect(pressKey("1", "⌫", "EUR", ",")).toBe("");
    expect(pressKey("", "00", "JPY", ",")).toBe("0");
  });

  test("40 characters are enough", () => {
    const text = "1+".repeat(19) + "1";
    expect(pressKey(text, "2", "EUR", ",")).toBe(`${text}2`);
    expect(pressKey(`${text}2`, "3", "EUR", ",")).toBeNull();
    expect(pressKey(`${text}2`, "+", "EUR", ",")).toBeNull();
  });
});
