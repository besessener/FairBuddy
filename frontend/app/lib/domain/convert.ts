import type { CurrencyCode, Minor, RateString } from "../client";
import { exponentOf } from "./currencies";

/** `num / den` with den > 0, halves away from zero. */
export function divideRounded(num: bigint, den: bigint): bigint {
  const half = num < 0n ? -den : den;
  return (2n * num + half) / (2n * den);
}

export function isRate(rate: string): boolean {
  return /^[0-9]{1,9}(?:\.[0-9]{1,12})?$/.test(rate) && /[1-9]/.test(rate);
}

/** `rate` is what one unit of `from` costs in `to`. */
export function convert(
  amount: Minor,
  rate: RateString,
  from: CurrencyCode,
  to: CurrencyCode,
): Minor {
  const [whole, fraction = ""] = rate.split(".");
  const num =
    BigInt(amount) * BigInt(whole + fraction) * 10n ** BigInt(exponentOf(to));
  const den = 10n ** BigInt(exponentOf(from) + fraction.length);
  return Number(divideRounded(num, den));
}
