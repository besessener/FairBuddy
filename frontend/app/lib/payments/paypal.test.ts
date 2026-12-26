import { expect, test } from "vitest";
import { parsePaypalHandle, paypalAsks, paypalUrl } from "./paypal";

test.each([
  ["AdaExample", "AdaExample"],
  [" @AdaExample ", "AdaExample"],
  ["paypal.me/AdaExample", "AdaExample"],
  ["www.paypal.me/AdaExample/", "AdaExample"],
  ["https://www.paypal.me/AdaExample/25EUR", "AdaExample"],
  [
    "https://www.paypal.com/paypalme/AdaExample?country.x=DE&locale.x=de_DE",
    "AdaExample",
  ],
  ["https://www.paypal.com/de/paypalme/AdaExample#top", "AdaExample"],
  ["HTTPS://PAYPAL.ME/ADAEXAMPLE", "ADAEXAMPLE"],
  ["A".repeat(20), "A".repeat(20)],
  ["A".repeat(21), null],
  ["", null],
  ["https://paypal.me/", null],
  ["ada-example", null],
  ["ada@example.com", null],
  ["Ädaexample", null],
  ["../AdaExample", null],
  ["javascript:alert(1)", null],
  ["https://paypal.me.example.com/AdaExample", null],
  ["https://example.com/paypal.me/AdaExample", null],
  ["AdaExample/\npaypal", "AdaExample"],
])("the name in %j is %j", (input, handle) => {
  expect(parsePaypalHandle(input)).toBe(handle);
});

test("PayPal asks for whole forints and Taiwan dollars, else for the exact amount", () => {
  expect(paypalAsks(1250, "EUR")).toBe(1250);
  expect(paypalAsks(1250, "JPY")).toBe(1250);
  expect(paypalAsks(125050, "HUF")).toBe(125100);
  expect(paypalAsks(125049, "TWD")).toBe(125000);
  expect(paypalAsks(49, "HUF")).toBeNull();
  expect(paypalAsks(1250, "TRY")).toBeNull();
  expect(paypalAsks(0, "EUR")).toBeNull();
});

test("only whole minor units make a link", () => {
  expect(paypalUrl("AdaExample", 12.5, "EUR")).toBeNull();
  expect(paypalUrl("AdaExample", Number.NaN, "EUR")).toBeNull();
});
