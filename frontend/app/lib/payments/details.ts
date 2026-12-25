import type { FieldCode, PaymentDetails, PaymentDetailsInput } from "../client";
import { isPlain } from "../domain/text";
import {
  ibanError,
  isAccountName,
  isBic,
  normalizeIban,
  normalizeName,
} from "./bank";

export type PaymentField = "handle" | "iban" | "bic" | "accountName" | "other";
type Checked = { value: string } | { error: FieldCode };

const NAME_LENGTH = 70;
const OTHER_LENGTH = 60;

function sized(value: string, max: number, valid: boolean): Checked {
  if (value === "") return { error: "required" };
  if (Array.from(value).length > max) return { error: "length" };
  return valid ? { value } : { error: "characters" };
}

/** What the server takes: the stored details without what it adds itself. */
export function detailsInput({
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

/** The server's checks for one payment detail. `handle` takes the bare name: see `parsePaypalHandle`. */
export function checkPaymentField(field: PaymentField, text: string): Checked {
  switch (field) {
    case "handle":
      return /^[A-Za-z0-9]{1,20}$/.test(text)
        ? { value: text }
        : { error: "format" };
    case "bic":
      return isBic(text) ? { value: text } : { error: "format" };
    case "iban": {
      const value = normalizeIban(text);
      const error = ibanError(value);
      return error ? { error } : { value };
    }
    case "accountName": {
      const value = normalizeName(text);
      return sized(value, NAME_LENGTH, isAccountName(value));
    }
    case "other": {
      const value = text.normalize("NFC").trim();
      return sized(
        value,
        OTHER_LENGTH,
        isPlain(value) && !/:\/\/|www\./i.test(value),
      );
    }
  }
}
