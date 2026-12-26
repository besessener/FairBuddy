import type { BankDetails, Minor } from "../client";
import { toDecimal } from "../domain/currencies";

/** Countries of the SEPA schemes (EPC409-09 version 8.0) with the length of their IBANs. */
const IBAN_LENGTHS = new Map(
  (
    "AD24 AL28 AT20 BE16 BG22 CH21 CY28 CZ24 DE22 DK18 EE20 ES24 FI18 FR27 " +
    "GB22 GI23 GR27 HR21 HU28 IE22 IS26 IT27 LI21 LT20 LU20 LV21 MC27 MD24 " +
    "ME22 MK19 MT31 NL18 NO15 PL28 PT25 RO24 RS22 SE24 SI19 SK24 SM27 VA22"
  )
    .split(" ")
    .map((entry) => [entry.slice(0, 2), Number(entry.slice(2))]),
);
/** In SEPA but not in the EEA: a transfer needs the BIC as well. */
const NEEDS_BIC = new Set("AD AL CH GB GI MC MD ME MK RS SM VA".split(" "));

export function normalizeIban(input: string): string {
  return input.replace(/[\s-]/g, "").toUpperCase();
}

/** Null for a country outside SEPA. */
export function ibanLength(iban: string): number | null {
  return IBAN_LENGTHS.get(iban.slice(0, 2)) ?? null;
}

export function ibanError(
  iban: string,
): "characters" | "iban_country" | "iban_length" | "iban_checksum" | null {
  if (!/^[A-Z]{2}[0-9]{2}[A-Z0-9]+$/.test(iban)) return "characters";
  const length = ibanLength(iban);
  if (length === null) return "iban_country";
  if (iban.length !== length) return "iban_length";
  const digits = Array.from(iban.slice(4) + iban.slice(0, 4), (char) =>
    parseInt(char, 36),
  ).join("");
  return BigInt(digits) % 97n === 1n ? null : "iban_checksum";
}

export function needsBic(iban: string): boolean {
  return NEEDS_BIC.has(iban.slice(0, 2));
}

export function isBic(bic: string): boolean {
  return /^[A-Z]{6}[A-Z0-9]{2}(?:[A-Z0-9]{3})?$/.test(bic);
}

export function normalizeName(input: string): string {
  return input.normalize("NFC").replace(/\s+/g, " ").trim();
}

export function isAccountName(name: string): boolean {
  return (
    /^[A-Za-z0-9À-ÖØ-öø-ɏḀ-ỿ /?:().,'+&-]{1,70}$/.test(name) &&
    !name.startsWith(" ")
  );
}

const SPELLED_OUT: Readonly<Record<string, string>> = {
  ä: "ae",
  ö: "oe",
  ü: "ue",
  Ä: "Ae",
  Ö: "Oe",
  Ü: "Ue",
  ß: "ss",
  æ: "ae",
  Æ: "Ae",
  œ: "oe",
  Œ: "Oe",
  ø: "o",
  Ø: "O",
  ł: "l",
  Ł: "L",
  đ: "d",
  Đ: "D",
  "’": "'",
  "–": "-",
};
const REFERENCE_LENGTH = 140;

/** A reference in the few characters every bank passes on. */
export function bankReference(text: string): string {
  return text
    .normalize("NFC")
    .replace(
      /[^\x20-\x7e]/g,
      (char) => SPELLED_OUT[char] ?? char.normalize("NFD"),
    )
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9/?:().,'+-]+/g, " ")
    .replace(/\/{2,}/g, "/")
    .replace(/^[ /]+|[ /]+$/g, "")
    .slice(0, REFERENCE_LENGTH);
}

const EPC_BYTES = 331;
const EPC_MAX_CENTS = 99_999_999_999;

/**
 * Content of a bank QR code: EPC069-12 version 3.1, version 002, UTF-8. Euro only.
 * Null when an account or an amount does not allow one.
 */
export function epcPayload(
  account: BankDetails,
  cents: Minor,
  reference: string,
): Uint8Array<ArrayBuffer> | null {
  const { name, iban, bic } = account;
  if (!isAccountName(name) || ibanError(iban) !== null) return null;
  if (bic === null ? needsBic(iban) : !isBic(bic)) return null;
  if (!Number.isSafeInteger(cents) || cents < 1 || cents > EPC_MAX_CENTS)
    return null;
  const encoder = new TextEncoder();
  const head = [
    "BCD",
    "002",
    "1",
    "SCT",
    bic ?? "",
    name,
    iban,
    `EUR${toDecimal(cents, 2)}`,
  ].join("\n");
  const separator = "\n\n\n";
  const room = EPC_BYTES - encoder.encode(head + separator).length;
  const text = bankReference(bankReference(reference).slice(0, room));
  return encoder.encode(text ? head + separator + text : head);
}
