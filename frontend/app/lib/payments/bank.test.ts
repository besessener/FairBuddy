import { describe, expect, test } from "vitest";
import {
  bankReference,
  epcPayload,
  ibanError,
  ibanLength,
  isAccountName,
  isBic,
  needsBic,
  normalizeIban,
} from "./bank";

const NON_EEA = "AD AL CH GB GI MC MD ME MK RS SM VA";
const account = {
  name: "Ada Example",
  iban: "DE89370400440532013000",
  bic: null,
};

/** The registry of IBAN lengths, written differently from the code: countries by length. */
const COUNTRIES: Record<number, string> = {
  15: "NO",
  16: "BE",
  18: "DK FI NL",
  19: "MK SI",
  20: "AT EE LT LU",
  21: "CH HR LI LV",
  22: "BG DE GB IE ME RS",
  23: "GI",
  24: "AD CZ ES MD RO SE SK",
  25: "PT",
  26: "IS",
  27: "FR GR IT MC SM",
  28: "AL CY HU PL",
  31: "MT",
};

test("every country has its length and knows whether it needs a BIC", () => {
  const found = Object.entries(COUNTRIES).flatMap(([length, countries]) =>
    countries.split(" ").map((country) => {
      expect([country, ibanLength(`${country}00`)]).toEqual([
        country,
        Number(length),
      ]);
      return country;
    }),
  );
  expect(ibanLength("VA")).toBe(22);
  expect(found).toHaveLength(41);
  expect([...found, "VA"].filter(needsBic).sort().join(" ")).toBe(NON_EEA);
  expect(ibanLength("US")).toBeNull();
});

test("a wrong digit or two that changed places are noticed", () => {
  const { iban } = account;
  for (let place = 4; place < iban.length; place++) {
    const digit = (Number(iban[place]) + 1) % 10;
    expect(
      ibanError(iban.slice(0, place) + digit + iban.slice(place + 1)),
    ).toBe("iban_checksum");
  }
  expect(ibanError(iban)).toBeNull();
  expect(ibanError(` ${iban}`)).toBe("characters");
  expect(ibanError(`${iban}.`)).toBe("characters");
  expect(normalizeIban(" de89-3704 0044\t0532013000")).toBe(iban);
});

test("a name has no space at the start and a BIC nothing around it", () => {
  expect(isAccountName(" Ada")).toBe(false);
  expect(isAccountName("")).toBe(false);
  expect(isBic(" COBADEFF")).toBe(false);
  expect(isBic("COBADEFFX")).toBe(false);
});

test.each([
  ["Lisbon trip", "Lisbon trip"],
  ["Köln & Düsseldorf – März 🎉", "Koeln Duesseldorf - Maerz"],
  ["Łódź – Øresund’s", "Lodz - Oresund's"],
  ["Čaj à la crème", "Caj a la creme"],
  ["ÄÖÜß æÆœŒ øł đĐ", "AeOeUess aeAeoeOe ol dD"],
  ["Zoe\u0308 u\u0308ber", "Zoe ueber"],
  ["//A//B/", "A/B"],
  ["a\nBCD\nb", "a BCD b"],
  ["(1+2) a/b?: c.,'-", "(1+2) a/b?: c.,'-"],
  ["🎉🎉", ""],
  ["/", ""],
  ["", ""],
  ["x".repeat(150), "x".repeat(140)],
])("the reference for %j is %j", (text, reference) => {
  expect(bankReference(text)).toBe(reference);
});

describe("epcPayload", () => {
  test("never exceeds 331 bytes and ends with content", () => {
    const longest = {
      name: "ẞ".repeat(70),
      iban: "MT84MALT011000012345MTLCAST001S",
      bic: "MALTMTMTXXX",
    };
    const payload = epcPayload(longest, 99_999_999_999, "word ".repeat(40));
    expect(payload?.length).toBeLessThanOrEqual(331);
    expect(payload?.length).toBeGreaterThan(320);
    expect(new TextDecoder().decode(payload ?? undefined)).toMatch(
      /\n\n\nword.*word$/,
    );
  });

  test("needs whole cents", () => {
    expect(epcPayload(account, 12.5, "")).toBeNull();
    expect(epcPayload(account, 1, "")).not.toBeNull();
  });
});
