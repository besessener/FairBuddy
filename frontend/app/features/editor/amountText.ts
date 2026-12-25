import type { CurrencyCode, Entry } from "../../lib/client";
import { exponentOf } from "../../lib/domain/currencies";
import { pressKey } from "../../lib/forms/amount";
import type { Format } from "../../lib/i18n/format";

const SIGNS: Record<string, string> = { "*": "×", "/": "÷", "-": "−" };

/** What a hardware keyboard types, with the signs of the number pad. */
export function typedAmount(text: string): string {
  return text.replace(/[*/-]/g, (sign) => SIGNS[sign] ?? sign);
}

/** The longer the amount, the smaller it is set. */
export function amountStep(
  symbol: string,
  amount: string,
): "xl" | "lg" | "md" | "sm" {
  // One sign more or less makes no difference; a code of three letters does.
  const { length } = symbol.length > 1 ? symbol + amount : amount;
  if (length <= 7) return "xl";
  if (length <= 10) return "lg";
  return length <= 14 ? "md" : "sm";
}

/** The symbol and the side of the number this language puts it on. */
export function symbolOf(
  format: Pick<Format, "money">,
  currency: CurrencyCode,
): { symbol: string; isBefore: boolean } {
  const text = format.money(0, currency);
  const symbol = text.replace(/[\d.,\s]/g, "");
  return { symbol, isBefore: text.startsWith(symbol) };
}

/** Rows of the number pad, by reading order. */
export function padKeys(
  currency: CurrencyCode,
  separator: "." | ",",
): string[] {
  const point = exponentOf(currency) === 0 ? "00" : separator;
  return [..."789÷456×123−", point, "0", "⌫", "+"];
}

/** Foreign currencies of the latest expenses, each once. */
export function recentCurrencies(
  entries: Entry[],
  main: CurrencyCode,
): CurrencyCode[] {
  const used = entries
    .map(({ currency }) => currency)
    .filter((currency) => currency !== main);
  return [...new Set(used)].slice(0, 4);
}

/** What most people look for, in this order. */
export const COMMON_CURRENCIES: readonly CurrencyCode[] = [
  ...["EUR", "USD", "GBP", "CHF", "PLN", "CZK", "DKK", "SEK", "NOK", "TRY"],
  "JPY",
];

/** By code or by name: the ones that start with the text first, then the common ones. */
export function findCurrencies(
  currencies: readonly CurrencyCode[],
  search: string,
  nameOf: (currency: CurrencyCode) => string,
): CurrencyCode[] {
  const wanted = search.trim().toLowerCase();
  const textOf = (currency: CurrencyCode) =>
    `${currency} ${nameOf(currency)}`.toLowerCase();
  const found = currencies.filter((currency) =>
    textOf(currency).includes(wanted),
  );
  const rank = (currency: CurrencyCode) => {
    const place = COMMON_CURRENCIES.indexOf(currency);
    const common = place < 0 ? COMMON_CURRENCIES.length : place;
    return textOf(currency).startsWith(wanted) ? common : common + 100;
  };
  return found.sort((a, b) => rank(a) - rank(b));
}

/** A key of the number pad at the caret. Null: the key has no meaning there. */
export function typeKey(
  text: string,
  selection: { start: number; end: number },
  key: string,
  currency: CurrencyCode,
  separator: "." | ",",
): { text: string; caret: number } | null {
  const { start, end } = selection;
  const isSelected = start !== end;
  // With everything selected, "+" goes on with the sum. A digit starts afresh.
  const goesOn = isSelected && "÷×−+".includes(key);
  const before = goesOn ? text : text.slice(0, start);
  const after = goesOn ? "" : text.slice(end);
  const pressed =
    isSelected && key === "⌫"
      ? before
      : pressKey(before, key, currency, separator);
  if (pressed === null) return null;
  // Typed again, so that nothing comes about that could not be typed.
  const next = [...after].reduce<string | null>(
    (sum, sign) =>
      sum === null ? null : pressKey(sum, sign, currency, separator),
    pressed,
  );
  return next === null ? null : { text: next, caret: pressed.length };
}
