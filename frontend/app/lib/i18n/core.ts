export type Language = "en" | "de";

/** English and German agree on when to use which, so `Intl.PluralRules`, slow to make, is not needed. */
type Plural = { one: string; other: string };
type Message = string | Plural;
type Names<S extends string> = S extends `${string}{${infer N}}${infer R}`
  ? N | Names<R>
  : never;
type ParamsOf<M> = M extends string
  ? Names<M>
  : M extends Plural
    ? Names<M["one"] | M["other"]> | "count"
    : never;
type Args<M> = [ParamsOf<M>] extends [never]
  ? []
  : [{ [K in ParamsOf<M>]: K extends "count" ? number : string }];
type Mirror<E> = { [K in keyof E]: E[K] extends string ? string : Plural };

export type Catalogue<E> = { en: E; de: Mirror<E> };
export type Translate<E> = <K extends keyof E>(
  key: K,
  ...params: Args<E[K]>
) => string;

export function defineMessages<const E extends Record<string, Message>>(
  en: E,
  de: Mirror<E>,
): Catalogue<E> {
  return { en, de };
}

/** Asks `make` once for each key. The formatters of the browser are slow to make, so each is made when it is needed. */
export function cached<K, V>(make: (key: K) => V): (key: K) => V {
  const values = new Map<K, V>();
  return (key) => {
    if (!values.has(key)) values.set(key, make(key));
    return values.get(key)!;
  };
}

const numbersOf = cached(
  (language: Language) => new Intl.NumberFormat(language),
);

export function translator<E>(
  catalogue: Catalogue<E>,
  language: Language,
): Translate<E> {
  return (key, ...[params]) => {
    const message = catalogue[language][key] as Message;
    const values = (params ?? {}) as Record<string, string | number>;
    const text =
      typeof message === "string"
        ? message
        : message[Number(values.count) === 1 ? "one" : "other"];

    return text.replace(/\{(\w+)\}/g, (_, name: string) => {
      const value = values[name]!;
      return typeof value === "number"
        ? numbersOf(language).format(value)
        : value;
    });
  };
}

/** The first language of the browser that the app speaks, unless one was chosen. */
export function resolveLanguage(
  chosen: Language | null,
  browser: readonly string[],
): Language {
  if (chosen) return chosen;
  for (const tag of browser) {
    const language = tag.split("-")[0]!.toLowerCase();
    if (language === "en" || language === "de") return language;
  }
  return "en";
}

/** Formats follow the region of the browser, for example `de-CH` or `en-GB`. */
export function resolveLocale(
  language: Language,
  browser: readonly string[],
): string {
  return (
    browser.find((tag) => new RegExp(`^${language}(-|$)`, "i").test(tag)) ??
    language
  );
}
