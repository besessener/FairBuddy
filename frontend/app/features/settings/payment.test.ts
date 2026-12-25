import { expect, it } from "vitest";

import { groupedIban, maskedIban, paypalPage } from "./payment";

const IBAN = "DE89370400440532013000";

it("writes an IBAN in fours, and hides most of it", () => {
  expect(groupedIban(IBAN)).toBe("DE89 3704 0044 0532 0130 00");
  expect(groupedIban("DE893704")).toBe("DE89 3704");
  expect(maskedIban(IBAN)).toBe("DE89 •••• 3000");
});

it("knows the page of a PayPal name", () => {
  expect(paypalPage("AdaExample")).toBe("https://paypal.me/AdaExample");
});
