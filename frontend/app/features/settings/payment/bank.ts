import type { BankDetails, FieldCode } from "../../../lib/client";
import {
  ibanLength,
  needsBic,
  normalizeIban,
} from "../../../lib/payments/bank";
import { checkPaymentField } from "../../../lib/payments/details";

export type BankField = keyof BankDetails;
export type BankForm = Record<BankField, string>;

/** The details as they are sent, or what is wrong with each field. */
export function readBank(
  form: BankForm,
):
  | { bank: BankDetails; errors: null }
  | { bank: null; errors: Partial<Record<BankField, FieldCode>> } {
  const errors: Partial<Record<BankField, FieldCode>> = {};
  const read = (
    field: BankField,
    checked: ReturnType<typeof checkPaymentField>,
  ) => {
    if ("value" in checked) return checked.value;
    errors[field] = checked.error;
    return "";
  };
  const name = read("name", checkPaymentField("accountName", form.name));
  const iban = form.iban.trim()
    ? read("iban", checkPaymentField("iban", form.iban))
    : read("iban", { error: "required" });
  const code = normalizeIban(form.bic);
  const isNeeded = needsBic(iban);
  const bic = code
    ? read("bic", checkPaymentField("bic", code))
    : isNeeded
      ? read("bic", { error: "required" })
      : null;
  return Object.keys(errors).length > 0
    ? { bank: null, errors }
    : { bank: { name, iban, bic }, errors: null };
}

/** For "A German IBAN has 22 characters, this one has 21." */
export function ibanLengths(text: string): {
  country: string;
  length: number;
  actual: number;
} {
  const iban = normalizeIban(text);
  return {
    country: iban.slice(0, 2),
    length: ibanLength(iban) ?? 0,
    actual: iban.length,
  };
}

export function countryName(code: string, language: string): string {
  return new Intl.DisplayNames(language, { type: "region" }).of(code) ?? code;
}
