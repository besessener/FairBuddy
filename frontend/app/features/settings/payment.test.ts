import { expect, it } from "vitest";

import { groupedIban, inputOf, maskedIban, paypalPage } from "./payment";

const IBAN = "DE89370400440532013000";

it("writes an IBAN in fours, and hides most of it", () => {
  expect(groupedIban(IBAN)).toBe("DE89 3704 0044 0532 0130 00");
  expect(groupedIban("DE893704")).toBe("DE89 3704");
  expect(maskedIban(IBAN)).toBe("DE89 •••• 3000");
});

it("sends only what the server takes", () => {
  const meta = { updatedAt: "2026-06-15T12:00:00Z", changed: true };
  expect(
    inputOf({
      paypal: { handle: "AdaExample", ...meta },
      bank: { name: "Ada", iban: IBAN, bic: null, ...meta },
      other: { text: "Wero", ...meta },
    }),
  ).toEqual({
    paypal: { handle: "AdaExample" },
    bank: { name: "Ada", iban: IBAN, bic: null },
    other: { text: "Wero" },
  });
  const nothing = { paypal: null, bank: null, other: null };
  expect(inputOf(nothing)).toEqual(nothing);
});

it("knows the page of a PayPal name", () => {
  expect(paypalPage("AdaExample")).toBe("https://paypal.me/AdaExample");
});
