import { expect, it } from "vitest";

import { CURRENCIES } from "../../lib/domain/currencyList";
import { currencyOptions, likelyCurrencies } from "./currencies";

it("starts with my own currency and those of my groups", () => {
  const groups = [{ currency: "CHF" }, { currency: "USD" }];
  expect(likelyCurrencies("USD", groups)).toEqual(["USD", "CHF", "EUR"]);
  expect(likelyCurrencies("EUR", [])).toEqual(["EUR"]);
});

it("lists every currency once", () => {
  const options = currencyOptions(
    ["USD", "EUR", "USD"],
    (code) => `name of ${code}`,
    { likely: "Suggested", all: "All" },
  );
  expect(options.slice(0, 2)).toEqual([
    { value: "USD", label: "USD · name of USD", group: "Suggested" },
    { value: "EUR", label: "EUR · name of EUR", group: "Suggested" },
  ]);
  expect(options[2]!.group).toBe("All");
  const unnamed = currencyOptions(["XCG"], (code) => code, {
    likely: "",
    all: "",
  });
  expect(unnamed[0]!.label).toBe("XCG");
  expect(options.map(({ value }) => value).sort()).toEqual(
    [...CURRENCIES].sort(),
  );
});
