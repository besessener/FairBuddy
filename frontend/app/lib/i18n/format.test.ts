import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { setClock } from "../clock";
import { createFormat } from "./format";

const plainSpaces = (text: string) => text.replace(/[\u00a0\u202f]/g, " ");

const en = createFormat("en-GB");
const de = createFormat("de-DE");

beforeEach(() => setClock(() => new Date(2026, 5, 15, 12).getTime()));
afterEach(() => setClock(null));

describe("money", () => {
  it("writes the amount in the way of the region", () => {
    expect(en.money(123450, "EUR")).toBe("€1,234.50");
    expect(plainSpaces(de.money(-1234567, "EUR"))).toBe("−12.345,67 €");
    expect(plainSpaces(createFormat("de-CH").money(123450, "CHF"))).toMatch(
      /^CHF 1['’]234\.50$/,
    );
  });

  it("uses the decimals of ISO 4217", () => {
    expect(plainSpaces(en.money(125050, "HUF"))).toBe("HUF 1,250.50");
    expect(en.money(500, "JPY")).toBe("JP¥500");
    expect(plainSpaces(en.money(1234, "KWD"))).toBe("KWD 1.234");
  });

  it("stays exact beyond the precision of a double", () => {
    expect(en.money(9007199254740991, "EUR")).toBe("€90,071,992,547,409.91");
  });

  it("shows a plus only when asked", () => {
    expect(en.money(450, "EUR")).toBe("€4.50");
    expect(en.money(450, "EUR", true)).toBe("+€4.50");
    expect(en.money(-450, "EUR", true)).toBe("−€4.50");
    expect(en.money(0, "EUR", true)).toBe("€0.00");
    expect(en.money(450, "EUR")).toBe("€4.50");
  });

  it("can be spoken", () => {
    expect(en.spokenMoney(1250, "EUR")).toBe("12.50 euros");
    expect(plainSpaces(de.spokenMoney(-1250, "EUR"))).toBe("−12,50 Euro");
    expect(en.spokenMoney(5, "JPY")).toBe("5 Japanese yen");
  });

  it("can be copied without symbol and grouping", () => {
    expect(en.plain(123450, "EUR")).toBe("1234.50");
    expect(de.plain(123450, "EUR")).toBe("1234,50");
    expect(de.plain(5, "EUR")).toBe("0,05");
    expect(de.plain(500, "JPY")).toBe("500");
  });
});

describe("date", () => {
  it("names today and yesterday", () => {
    expect(en.date("2026-06-15")).toBe("Today");
    expect(de.date("2026-06-15", "short")).toBe("Heute");
    expect(en.date("2026-06-14")).toBe("Yesterday");
    expect(de.date("2026-06-14")).toBe("Gestern");
  });

  it("writes other days with the year only when it differs", () => {
    expect(en.date("2026-06-16")).toBe("16 Jun");
    expect(en.date("2026-06-13")).toBe("13 Jun");
    expect(de.date("2025-12-24")).toBe("24. Dez. 2025");
  });

  it("writes the full date and the month", () => {
    expect(en.date("2026-06-15", "long")).toBe("15 June 2026");
    expect(de.date("2026-03-14", "long")).toBe("14. März 2026");
    expect(en.date("2026-06-01", "month")).toBe("June 2026");
    expect(en.date("2026-06-15", "weekday")).toBe("Mon");
    expect(en.date("2025-06-01", "day")).toBe(
      en.date("2025-06-01").replace(/,? 2025/, ""),
    );
    expect(de.date("2025-03-31", "month")).toBe("März 2025");
    expect(de.date("2025-03-31", "weekday")).toBe("Mo");
  });
});

it("writes the time of the device", () => {
  const at = new Date(2026, 5, 15, 14, 32).toISOString();
  expect(en.time(at)).toBe("14:32");
  expect(createFormat("en-US").time(at)).toMatch(/^2:32\sPM$/);
});

it("joins a list", () => {
  expect(en.list(["Ada", "Ben", "Mia"])).toBe("Ada, Ben and Mia");
  expect(de.list(["Ada", "Ben", "Mia"])).toBe("Ada, Ben und Mia");
});

it("names a currency", () => {
  expect(en.currencyName("CZK")).toBe("Czech Koruna");
  for (const code of ["SLE", "XCG", "ZWG"])
    expect(en.currencyName(code)).not.toBe(code);
  expect(de.currencyName("CZK")).toBe("Tschechische Krone");
});

it("knows the decimal separator of the region", () => {
  expect(en.separator).toBe(".");
  expect(de.separator).toBe(",");
  expect(createFormat("de-CH").separator).toBe(".");
});
