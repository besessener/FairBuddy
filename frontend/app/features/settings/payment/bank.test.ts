import { describe, expect, it } from "vitest";

import { countryName, ibanLengths, readBank } from "./bank";

const IBAN = "DE89370400440532013000";
const form = {
  name: "Ada Example",
  iban: "de89 3704 0044 0532 0130 00",
  bic: "",
};

describe("readBank", () => {
  it("tidies up what was typed", () => {
    expect(readBank(form)).toEqual({
      bank: { name: "Ada Example", iban: IBAN, bic: null },
      errors: null,
    });
    expect(readBank({ ...form, bic: "cobadeffxxx " }).bank?.bic).toBe(
      "COBADEFFXXX",
    );
  });

  it("names every field that is wrong", () => {
    expect(readBank({ name: "", iban: " ", bic: "x" })).toEqual({
      bank: null,
      errors: { name: "required", iban: "required", bic: "format" },
    });
    expect(readBank({ ...form, iban: `${IBAN.slice(0, -1)}1` }).errors).toEqual(
      { iban: "iban_checksum" },
    );
  });

  it("asks for a BIC only where banks need it", () => {
    const swiss = { ...form, iban: "CH9300762011623852957" };
    expect(readBank(swiss).errors).toEqual({ bic: "required" });
    expect(readBank({ ...swiss, bic: "UBSWCHZH" }).errors).toBeNull();
  });
});

it("compares the length of an IBAN with its country", () => {
  expect(ibanLengths("de89 3704")).toEqual({
    country: "DE",
    length: 22,
    actual: 8,
  });
  expect(ibanLengths("XX12").length).toBe(0);
});

it("names a country in the language of the reader", () => {
  expect(countryName("DE", "en")).toBe("Germany");
  expect(countryName("DE", "de")).toBe("Deutschland");
});
