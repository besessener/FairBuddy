import {
  type Catalogue,
  type Language,
  type Translate,
  translator,
} from "../lib/i18n/core";

type Money = (cents: number) => string;

/** The full `createFormat` knows every currency, which is too much for this page. */
function euros(language: Language): Money {
  const format = new Intl.NumberFormat(language, {
    style: "currency",
    currency: "EUR",
  });
  return (cents) => format.format(cents / 100);
}

/** Writes both languages into the page; CSS shows the one of `<html lang>`. */
export function bilingual<E>(catalogue: Catalogue<E>) {
  const speakers = (["en", "de"] as const).map((language) => ({
    language,
    t: translator(catalogue, language),
    money: euros(language),
  }));
  return (write: (t: Translate<E>, money: Money) => string) =>
    speakers.map(({ language, t, money }) => (
      <span key={language} data-words={language} lang={language}>
        {write(t, money)}
      </span>
    ));
}
