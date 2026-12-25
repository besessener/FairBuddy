import type { CurrencyCode, IsoDate, IsoTime, Minor } from "../client";
import { todayLocal } from "../clock";
import { exponentOf, toDecimal } from "../domain/currencies";

export interface Format {
  money(amount: Minor, currency: CurrencyCode, signed?: boolean): string;
  spokenMoney(amount: Minor, currency: CurrencyCode): string;
  /** For copying and inputs: no symbol, no grouping. */
  plain(amount: Minor, currency: CurrencyCode): string;
  /**
   * `short` says Today and Yesterday, `long` is always the full date for use inside a sentence,
   * `day` leaves the year out, `month` is month and year.
   */
  date(date: IsoDate, style?: "short" | "day" | "long" | "month"): string;
  time(at: IsoTime): string;
  list(items: string[]): string;
  currencyName(currency: CurrencyCode): string;
  separator: "." | ",";
}

type Numeral = Intl.StringNumericLiteral;

const DATE_STYLES = {
  short: { day: "numeric", month: "short" },
  day: { day: "numeric", month: "short" },
  dated: { day: "numeric", month: "short", year: "numeric" },
  long: { day: "numeric", month: "long", year: "numeric" },
  month: { month: "long", year: "numeric" },
} as const satisfies Record<string, Intl.DateTimeFormatOptions>;

/** Those that browsers do not know yet; they give the code back. */
const NEW_CURRENCIES: Record<CurrencyCode, Record<"en" | "de", string>> = {
  SLE: { en: "Sierra Leonean Leone", de: "Sierra-leonischer Leone" },
  XCG: { en: "Caribbean Guilder", de: "Karibischer Gulden" },
  ZWG: { en: "Zimbabwe Gold", de: "Simbabwe-Gold" },
};

const DAY = 86_400_000;

function cached<V>(make: (key: string) => V): (key: string) => V {
  const values = new Map<string, V>();
  return (key) => {
    if (!values.has(key)) values.set(key, make(key));
    return values.get(key)!;
  };
}

export function createFormat(locale: string): Format {
  const symbols = cached((key) => {
    const [currency, sign] = key.split(" ");
    const digits = exponentOf(currency!);
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
      signDisplay: sign ? "exceptZero" : "auto",
    });
  });
  const names = cached((currency) => {
    const digits = exponentOf(currency);
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      currencyDisplay: "name",
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
  });
  const dates = cached(
    (style) =>
      new Intl.DateTimeFormat(locale, {
        ...DATE_STYLES[style as keyof typeof DATE_STYLES],
        timeZone: "UTC",
      }),
  );
  const relative = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  const times = new Intl.DateTimeFormat(locale, { timeStyle: "short" });
  const lists = new Intl.ListFormat(locale);
  const currencies = new Intl.DisplayNames(locale, { type: "currency" });
  const separator = new Intl.NumberFormat(locale).format(1.5).includes(",")
    ? ","
    : ".";

  // The app writes a real minus sign; most locales give a hyphen.
  const minus = (text: string) => text.replace("-", "\u2212");
  const exact = (amount: Minor, currency: CurrencyCode) =>
    toDecimal(amount, exponentOf(currency)) as Numeral;

  return {
    money: (amount, currency, signed = false) =>
      minus(
        symbols(signed ? `${currency} signed` : currency).format(
          exact(amount, currency),
        ),
      ),
    spokenMoney: (amount, currency) =>
      minus(names(currency).format(exact(amount, currency))),
    plain: (amount, currency) =>
      exact(amount, currency).replace(".", separator),
    date(date, style = "short") {
      const day = new Date(date);
      if (style !== "short") return dates(style).format(day);

      const today = todayLocal();
      const distance = (Date.parse(date) - Date.parse(today)) / DAY;
      if (distance === 0 || distance === -1) {
        const text = relative.format(distance, "day");
        return text.charAt(0).toUpperCase() + text.slice(1);
      }
      const sameYear = date.slice(0, 4) === today.slice(0, 4);
      return dates(sameYear ? "short" : "dated").format(day);
    },
    time: (at) => times.format(new Date(at)),
    list: (items) => lists.format(items),
    currencyName: (currency) => {
      const name = currencies.of(currency)!;
      if (name !== currency) return name;
      return (
        NEW_CURRENCIES[currency]?.[locale.startsWith("de") ? "de" : "en"] ??
        name
      );
    },
    separator,
  };
}
