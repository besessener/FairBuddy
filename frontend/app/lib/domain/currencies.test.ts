import { expect, test } from "vitest";
import { toDecimal } from "./currencies";
import { CURRENCIES, isCurrency } from "./currencyList";
import { currencyOfLocales } from "./regions";

test("currencies are sorted and known", () => {
  expect([...CURRENCIES].sort()).toEqual(CURRENCIES);
  expect(CURRENCIES.every(isCurrency)).toBe(true);
  expect(isCurrency("BGN")).toBe(false);
  expect(isCurrency("eur")).toBe(false);
  const official = Intl.supportedValuesOf("currency");
  expect(CURRENCIES.filter((code) => !official.includes(code))).toEqual([]);
});

test.each([
  [1250, 2, "12.50"],
  [5, 2, "0.05"],
  [0, 2, "0.00"],
  [-5, 2, "-0.05"],
  [-123456, 3, "-123.456"],
  [7, 3, "0.007"],
  [1250, 0, "1250"],
  [0, 0, "0"],
  [100000000000, 2, "1000000000.00"],
])("%i with %i decimals is %s", (amount, exponent, text) => {
  expect(toDecimal(amount, exponent)).toBe(text);
});

test.each([
  [["de-DE", "en-US"], "EUR"],
  [["en", "en-GB"], "GBP"],
  [["de", "de-CH"], "CHF"],
  [["zh-Hant-TW"], "TWD"],
  [["en-US@posix"], "USD"],
  [["pt-br"], "BRL"],
  [["fil-PH"], "PHP"],
  [["cs-CZ"], "CZK"],
  [["en-001", "ja-JP"], "JPY"],
  [["en-u-ca-gregory"], "EUR"],
  [["en-ZZ"], "EUR"],
  [["x-en-US"], "EUR"],
  [["C"], "EUR"],
  [[], "EUR"],
])("the currency for %j is %s", (locales, currency) => {
  expect(currencyOfLocales(locales)).toBe(currency);
});

test("every region has a currency from the list", () => {
  const letters = Array.from("ABCDEFGHIJKLMNOPQRSTUVWXYZ");
  const regions = letters.flatMap((a) => letters.map((b) => a + b));
  const found = regions.map((region) =>
    currencyOfLocales([`en-${region}`, "en-US"]),
  );
  expect(found.every(isCurrency)).toBe(true);
  const listed = (currency: string) =>
    regions.filter((_, index) => found[index] === currency);
  expect(listed("CHF")).toEqual(["CH", "LI"]);
  expect(listed("DKK")).toEqual(["DK", "FO", "GL"]);
  expect(listed("GBP")).toEqual(["GB", "GG", "IM", "JE"]);
  expect(listed("EUR").join(" ")).toBe(
    "AD AT BE BG CY DE EE ES FI FR GR HR IE IT LT LU LV MC ME MT NL PT SI SK SM VA XK",
  );
});
