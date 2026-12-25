import type { CurrencyCode, Minor } from "../client";

// ISO 4217, written out: `Intl` disagrees with the standard, for example about HUF.
export const NO_DECIMALS = new Set(
  "BIF CLP DJF GNF ISK JPY KMF KRW PYG RWF UGX VND VUV XAF XOF XPF".split(" "),
);
export const THREE_DECIMALS = new Set("BHD IQD JOD KWD LYD OMR TND".split(" "));
export function exponentOf(currency: CurrencyCode): 0 | 2 | 3 {
  if (NO_DECIMALS.has(currency)) return 0;
  return THREE_DECIMALS.has(currency) ? 3 : 2;
}

/** Exact decimal text with a dot, such as `-12.50`. */
export function toDecimal(amount: Minor, exponent: number): string {
  const digits = String(Math.abs(amount)).padStart(exponent + 1, "0");
  const point = digits.length - exponent;
  const text =
    exponent === 0
      ? digits
      : `${digits.slice(0, point)}.${digits.slice(point)}`;
  return amount < 0 ? `-${text}` : text;
}
