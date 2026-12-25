import type { PaymentDetails, PaymentDetailsInput } from "../../lib/client";

/** In fours, as on a bank card. */
export function groupedIban(iban: string): string {
  return iban.replace(/(.{4})(?=.)/g, "$1 ");
}

export function maskedIban(iban: string): string {
  return `${iban.slice(0, 4)} •••• ${iban.slice(-4)}`;
}

/** What the server takes: the stored details without what it adds itself. */
export function inputOf({
  paypal,
  bank,
  other,
}: PaymentDetails): PaymentDetailsInput {
  return {
    paypal: paypal && { handle: paypal.handle },
    bank: bank && { name: bank.name, iban: bank.iban, bic: bank.bic },
    other: other && { text: other.text },
  };
}

/** Where people can look up whether the name is really theirs. */
export function paypalPage(handle: string): string {
  return `https://paypal.me/${handle}`;
}
