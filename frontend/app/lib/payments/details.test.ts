import { expect, it } from "vitest";

import { detailsInput } from "./details";

it("sends only what the server takes", () => {
  const meta = { updatedAt: "2026-06-15T12:00:00Z", changed: true };
  expect(
    detailsInput({
      paypal: { handle: "AdaExample", ...meta },
      bank: { name: "Ada", iban: "DE89370400440532013000", bic: null, ...meta },
      other: { text: "Wero", ...meta },
    }),
  ).toEqual({
    paypal: { handle: "AdaExample" },
    bank: { name: "Ada", iban: "DE89370400440532013000", bic: null },
    other: { text: "Wero" },
  });
  const nothing = { paypal: null, bank: null, other: null };
  expect(detailsInput(nothing)).toEqual(nothing);
});
