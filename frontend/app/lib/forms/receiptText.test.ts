import { describe, expect, it } from "vitest";

import { readReceipt } from "./receiptText";

const items = (text: string, currency = "EUR") =>
  readReceipt(text, currency).items.map(
    ({ name, price }) => `${name}|${price}`,
  );

describe("a pasted receipt", () => {
  it("reads names and prices of a German bill", () => {
    const text = `Trattoria Rosa
      Tisch 12
      2 x Cola  7,00
      1x Lasagne ........ 12,50 A
      Tiramisù 6,00 €
      Zwischensumme 25,50
      MwSt 7% 1,67
      SUMME EUR 25,50
      Bar 30,00
      Rückgeld 4,50`;
    expect(readReceipt(text, "EUR")).toEqual({
      items: [
        { name: "2 × Cola", price: "7,00" },
        { name: "Lasagne", price: "12,50" },
        { name: "Tiramisù", price: "6,00" },
      ],
      total: 2550,
    });
  });

  it("reads an English one", () => {
    const text =
      "Table 4\nFish\t$18.50\nHouse wine 1,200.00\nDiscount -3.00\nSubtotal 1,218.50\nTax 1.50\nTotal $1,220.00\nVISA 1,220.00";
    expect(items(text)).toEqual(["Fish|18.50", "House wine|1,200.00"]);
    expect(readReceipt(text, "USD").total).toBe(122_000);
  });

  it.each([
    ["Grand total 5.00"],
    ["Amount due 5.00"],
    ["Gesamtbetrag 5,00"],
    ["Zu zahlen 5,00 EUR"],
  ])("knows %s as the total", (text) => {
    expect(readReceipt(text, "EUR")).toEqual({ items: [], total: 500 });
  });

  it("does not take a dish for the total", () => {
    expect(readReceipt("Totally vegan 5.00", "EUR")).toEqual({
      items: [{ name: "Totally vegan", price: "5.00" }],
      total: null,
    });
  });

  it("puts two columns together again", () => {
    expect(items("Rosa\nFish\nRice\n18,50\n9,00\nWine 4,00")).toEqual([
      "Fish|18,50",
      "Rice|9,00",
      "Wine|4,00",
    ]);
    expect(items("18,50\n9,00")).toEqual([]);
    expect(items("Fish\nTotal\n18,50\n18,50")).toEqual(["Fish|18,50"]);
  });

  it("takes whole numbers only when there is nothing better", () => {
    expect(items("Fish 18\nRice 9")).toEqual(["Fish|18", "Rice|9"]);
    expect(items("Seat 18\nRice 9,00")).toEqual(["Rice|9,00"]);
    expect(items("Sushi ¥1,200\nTea 300", "JPY")).toEqual([
      "Sushi|1,200",
      "Tea|300",
    ]);
  });

  it("leaves out what is no item", () => {
    expect(items("")).toEqual([]);
    expect(items("*** 5.00\nWater 0.00\nTel 0123 45.67")).toEqual([]);
    expect(items("Barolo 5.00\nBar 5.00")).toEqual(["Barolo|5.00"]);
  });

  it("keeps names and lists short", () => {
    const [long] = readReceipt(`${"x".repeat(500)} 5.00`, "EUR").items;
    expect(long!.name.length).toBeLessThan(200);
    const many = Array.from({ length: 300 }, () => "Tea 1.00").join("\n");
    const { length } = items(many);
    expect(length).toBeGreaterThan(10);
    expect(length).toBeLessThan(300);
  });
});
