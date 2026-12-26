import type { CurrencyCode, Minor } from "../client";
import { divideRounded } from "../domain/convert";
import { exponentOf, toDecimal } from "../domain/currencies";

/**
 * Decimals PayPal accepts, from its list of REST currencies. HUF and TWD have two in ISO 4217 but none here.
 * Left out: RUB, and BRL, CNY and MYR, which only work within one country.
 */
const PAYPAL_EXPONENTS = new Map<CurrencyCode, 0 | 2>([
  ...(["HUF", "JPY", "TWD"] as const).map((code) => [code, 0] as const),
  ..."AUD CAD CHF CZK DKK EUR GBP HKD ILS MXN NOK NZD PHP PLN SEK SGD THB USD"
    .split(" ")
    .map((code) => [code, 2] as const),
]);

const HANDLE = /^[A-Za-z0-9]{1,20}$/;
const PREFIX =
  /^(?:https?:\/\/)?(?:www\.)?(?:paypal\.me\/|paypal\.com\/(?:[a-z]{2}\/)?paypalme\/)/i;

/** The PayPal.Me name in what people paste. Null for anything else, also for addresses of other sites. */
export function parsePaypalHandle(input: string): string | null {
  const handle = input
    .trim()
    .replace(PREFIX, "")
    .replace(/^@/, "")
    .replace(/[/?#].*$/s, "");
  return HANDLE.test(handle) ? handle : null;
}

/** Whole units of the smallest step PayPal knows, with its number of decimals. */
function paypalAmount(
  amount: Minor,
  currency: CurrencyCode,
): { units: number; exponent: 0 | 2; step: number } | null {
  const exponent = PAYPAL_EXPONENTS.get(currency);
  if (exponent === undefined || !Number.isSafeInteger(amount) || amount <= 0)
    return null;
  const step = 10 ** (exponentOf(currency) - exponent);
  const units = Number(divideRounded(BigInt(amount), BigInt(step)));
  return units === 0 ? null : { units, exponent, step };
}

/** What PayPal will ask for, in minor units. Differs for HUF and TWD. Null: PayPal cannot. */
export function paypalAsks(
  amount: Minor,
  currency: CurrencyCode,
): Minor | null {
  const asked = paypalAmount(amount, currency);
  return asked && asked.units * asked.step;
}

export function paypalUrl(
  handle: string,
  amount: Minor,
  currency: CurrencyCode,
): string | null {
  const asked = paypalAmount(amount, currency);
  if (!asked || !HANDLE.test(handle)) return null;
  return `https://paypal.me/${handle}/${toDecimal(asked.units, asked.exponent)}${currency}`;
}
