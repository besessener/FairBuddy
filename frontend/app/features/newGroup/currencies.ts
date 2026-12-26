import type { CurrencyCode, Group } from "../../lib/client";
import { CURRENCIES } from "../../lib/domain/currencyList";

/** Those somebody is likely to need stand first; every code is there once. */
export function currencyOptions(
  likely: readonly CurrencyCode[],
  name: (currency: CurrencyCode) => string,
  labels: { likely: string; all: string },
): { value: CurrencyCode; label: string; group: string }[] {
  const first = [...new Set(likely)];
  // A browser does not know every name; then it gives back the code.
  const option = (group: string) => (value: CurrencyCode) => ({
    value,
    label: [...new Set([value, name(value)])].join(" · "),
    group,
  });
  return [
    ...first.map(option(labels.likely)),
    ...CURRENCIES.filter((code) => !first.includes(code)).map(
      option(labels.all),
    ),
  ];
}

export function likelyCurrencies(
  own: CurrencyCode,
  groups: readonly Pick<Group, "currency">[],
): CurrencyCode[] {
  return [...new Set([own, ...groups.map(({ currency }) => currency), "EUR"])];
}
