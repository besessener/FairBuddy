import type { CurrencyCode } from "../client";

const REGIONS: Record<CurrencyCode, string> = {
  AED: "AE",
  ARS: "AR",
  AUD: "AU",
  BRL: "BR",
  CAD: "CA",
  CHF: "CH LI",
  CLP: "CL",
  CNY: "CN",
  COP: "CO",
  CZK: "CZ",
  DKK: "DK FO GL",
  EGP: "EG",
  EUR: "AD AT BE BG CY DE EE ES FI FR GR HR IE IT LT LU LV MC ME MT NL PT SI SK SM VA XK",
  GBP: "GB GG IM JE",
  HKD: "HK",
  HUF: "HU",
  IDR: "ID",
  ILS: "IL",
  INR: "IN",
  ISK: "IS",
  JPY: "JP",
  KRW: "KR",
  MAD: "MA",
  MXN: "MX",
  MYR: "MY",
  NOK: "NO",
  NZD: "NZ",
  PEN: "PE",
  PHP: "PH",
  PLN: "PL",
  RON: "RO",
  RSD: "RS",
  SAR: "SA",
  SEK: "SE",
  SGD: "SG",
  THB: "TH",
  TRY: "TR",
  TWD: "TW",
  UAH: "UA",
  USD: "US PR EC SV",
  VND: "VN",
  ZAR: "ZA",
};
const CURRENCY_OF_REGION = new Map(
  Object.entries(REGIONS).flatMap(([currency, regions]) =>
    regions.split(" ").map((region) => [region, currency] as const),
  ),
);

/** Currency of the first locale that names a known region, else EUR. */
export function currencyOfLocales(locales: readonly string[]): CurrencyCode {
  for (const locale of locales) {
    // Not `Intl.Locale`: some browsers report names it refuses, such as `en-US@posix`.
    const region = /^[a-z]{2,3}(?:-[a-z]{4})?-([a-z]{2})(?![a-z])/i.exec(
      locale,
    )?.[1];
    const currency = CURRENCY_OF_REGION.get((region ?? "").toUpperCase());
    if (currency) return currency;
  }
  return "EUR";
}
