import type {
  Category,
  CurrencyCode,
  Group,
  IsoDate,
  MemberId,
  Minor,
} from "../client";
import { isCurrency } from "../domain/currencyList";
import { CATEGORIES } from "../domain/limits";
import { addDays } from "../domain/schedule";
import { fold } from "../fold";
import { parseAmount } from "./amount";

/** One line such as `pizza 24,50 @mia #food 5.6.`. */
export interface QuickAdd {
  title: string;
  /** As typed, for the amount field of the editor. Empty: there is more than one candidate. */
  amount: string;
  minor: Minor | null;
  currency: CurrencyCode;
  /** Null: no day was named, so it is today. */
  date: IsoDate | null;
  /** Null: nobody was named, so it is me. */
  payer: MemberId | null;
  category: Category | null;
  /** Everything was understood. Otherwise a person has to look at it before it is saved. */
  clear: boolean;
}

export interface QuickAddOptions {
  group: Pick<Group, "currency" | "me" | "members">;
  today: IsoDate;
  /** What people may call themselves, such as "me" and "ich". */
  self: readonly string[];
  /** Every name a category goes by, in all languages. */
  categoryNames: Record<Category, readonly string[]>;
}

/** Signs that several currencies share name the group's own one, if it is among them. */
const SIGNS = new Map(
  Object.entries({
    "€": "EUR",
    $: "USD AUD CAD NZD HKD SGD MXN TWD ARS CLP COP",
    "£": "GBP",
    "¥": "JPY CNY",
    "₹": "INR",
    "₺": "TRY",
    "₩": "KRW",
    "₪": "ILS",
    "₫": "VND",
    "฿": "THB",
    "₴": "UAH",
    zł: "PLN",
    kč: "CZK",
    ft: "HUF",
  }),
);

/** Also `2x18,50`, because no keyboard has a ×, and `12,-` for a whole amount. */
const NUMBER = String.raw`\d[\d.,'’]*(?:[+×*x]\d[\d.,]*)*(?:(?<=[.,])[-–—]{1,2})?`;
const SIGN = [...SIGNS.keys()]
  .map((sign) => sign.replaceAll("$", String.raw`\$`))
  .join("|");
const AMOUNT = new RegExp(
  `^(${SIGN}|[a-z]{3})?(${NUMBER})(${SIGN}|[a-z]{3})?$`,
  "i",
);

/** How many days ago. */
const DAYS = new Map([
  ["today", 0],
  ["heute", 0],
  ["yesterday", 1],
  ["gestern", 1],
]);

function isoDate(year: number, month: number, day: number): IsoDate | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  // The 31st of a shorter month would be a day of the next one.
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day
    ? date.toISOString().slice(0, 10)
    : null;
}

/**
 * `yesterday`, `5.6.`, `5.6.2026` or `2026-06-05`. Not `5/6`, which is another day in another country, and not
 * `5.6`, which is an amount. Without a year it is the last time there was such a day.
 */
function dateOf(word: string, today: IsoDate): IsoDate | null {
  const ago = DAYS.get(word.toLowerCase());
  if (ago !== undefined) return addDays(today, -ago);
  const iso = /^(\d{4})-(\d\d)-(\d\d)$/.exec(word);
  if (iso) return isoDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const short = /^(\d\d?)\.(\d\d?)\.(\d{4})?$/.exec(word);
  if (!short) return null;
  const [day, month] = [Number(short[1]), Number(short[2])];
  if (short[3]) return isoDate(Number(short[3]), month, day);
  const year = Number(today.slice(0, 4));
  // Eight years back there was a 29th of February in any case.
  for (let back = 0; back <= 8; back += 1) {
    const date = isoDate(year - back, month, day);
    if (date && date <= today) return date;
  }
  return null;
}

/** Lower case, without accents and spaces, so that `@annalena` finds "Anna Léna". */
export function plainName(text: string): string {
  return fold(text).replace(/\s/g, "");
}

function currencyOf(mark: string, own: CurrencyCode): CurrencyCode | null {
  const shared = SIGNS.get(mark.toLowerCase())?.split(" ");
  if (shared) return shared.includes(own) ? own : shared[0]!;
  const code = mark.toUpperCase();
  return isCurrency(code) ? code : null;
}

/** A word of its own names a currency only in capitals: "all 20" is not Albanian. */
function currencyWord(word: string, own: CurrencyCode): CurrencyCode | null {
  const isName = SIGNS.has(word.toLowerCase()) || word === word.toUpperCase();
  return isName ? currencyOf(word, own) : null;
}

interface Named<K> {
  key: K;
  names: readonly string[];
  /** Words that only count when they are typed in full: `me` is no beginning of Mel. */
  aliases?: readonly string[];
}

/** The one whose name is typed in full, else the only one that starts like it, else null. */
function match<K>(text: string, candidates: Named<K>[]): K | null {
  const wanted = plainName(text);
  if (!wanted) return null;
  const found = (isIt: (name: string) => boolean) =>
    candidates.filter(({ names }) =>
      names.some((name) => isIt(plainName(name))),
    );
  const exact = found((name) => name === wanted);
  const alias = candidates.filter(({ aliases }) => aliases?.includes(wanted));
  const [first, ...others] =
    [exact, alias].find(({ length }) => length > 0) ??
    found((name) => name.startsWith(wanted));
  return first && others.length === 0 ? first.key : null;
}

interface Candidate {
  from: number;
  to: number;
  text: string;
  currency: CurrencyCode | null;
}

function amountAt(
  words: string[],
  index: number,
  own: CurrencyCode,
): Candidate | null {
  const [, before, typed, after] = AMOUNT.exec(words[index]!) ?? [];
  if (!typed) return null;
  const text = typed.replace(/[.,][-–—]+$/, "").replace(/x/gi, "×");
  const mark = before ?? after;
  if (before && after) return null;
  if (mark) {
    const currency = currencyOf(mark, own);
    return currency ? { from: index, to: index, text, currency } : null;
  }
  for (const beside of [index + 1, index - 1]) {
    const word = words[beside];
    const currency = word ? currencyWord(word, own) : null;
    if (currency) {
      const [from, to] = [Math.min(index, beside), Math.max(index, beside)];
      return { from, to, text, currency };
    }
  }
  return { from: index, to: index, text, currency: null };
}

/** `Bus 42 3,20`: next to a bare number, the one with a currency or decimals is the price. */
function pickAmount(candidates: Candidate[]): Candidate | null {
  if (candidates.length === 1) return candidates[0]!;
  const priced = candidates.filter(
    ({ text, currency }) => currency !== null || /[.,]\d\d?$/.test(text),
  );
  return priced.length === 1 ? priced[0]! : null;
}

function capitalize(text: string): string {
  const [first = ""] = text;
  return first.toUpperCase() + text.slice(first.length);
}

/** Null when there is nothing to add yet: no amount at all. */
export function parseQuickAdd(
  line: string,
  { group, today, self, categoryNames }: QuickAddOptions,
): QuickAdd | null {
  const tokens = line.trim().split(/\s+/);
  const named = (sign: string) =>
    tokens.filter((token) => token.startsWith(sign) && token.length > 1);
  const people = named("@");
  const tags = named("#");
  const plain = tokens.filter((token) => !/^[@#]/.test(token));
  const days = plain.map((word) => dateOf(word, today));
  const dates = days.filter((date) => date !== null);
  const words = plain.filter((_, index) => days[index] === null);

  const candidates = words
    .map((_, index) => amountAt(words, index, group.currency))
    .filter((candidate) => candidate !== null);
  if (candidates.length === 0) return null;
  const picked = pickAmount(candidates);
  const currency = picked?.currency ?? group.currency;
  const parsed = picked && parseAmount(picked.text, currency);
  const minor = parsed && "minor" in parsed ? parsed.minor : null;

  const payer =
    people.length === 1
      ? match(
          people[0]!.slice(1),
          group.members
            .filter((member) => !member.archived)
            .map(({ id, name }) => ({
              key: id,
              names: [name],
              aliases: id === group.me ? self : [],
            })),
        )
      : null;
  const category =
    tags.length === 1
      ? match(
          tags[0]!.slice(1),
          CATEGORIES.map((key) => ({ key, names: categoryNames[key] })),
        )
      : null;

  const title = words.filter(
    (_, index) => !picked || index < picked.from || index > picked.to,
  );
  return {
    title: capitalize(title.join(" ")),
    amount: picked?.text ?? "",
    minor,
    currency,
    date: dates.length === 1 ? dates[0]! : null,
    payer,
    category,
    clear:
      minor !== null &&
      dates.length <= 1 &&
      currency === group.currency &&
      people.length === (payer ? 1 : 0) &&
      tags.length === (category ? 1 : 0),
  };
}

export interface Completion<K> {
  key: K;
  label: string;
  /** The whole line with the word finished. */
  line: string;
}

/** While the last word starts with `sign`: everything it could become. */
export function completions<K>(
  line: string,
  sign: "@" | "#",
  options: readonly { key: K; label: string; names: readonly string[] }[],
): Completion<K>[] {
  const [, before, typed] =
    new RegExp(`^(.*?)(?<!\\S)${sign}(\\S*)$`, "s").exec(line) ?? [];
  if (before === undefined || typed === undefined) return [];
  const wanted = plainName(typed);
  const starts = (name: string) => plainName(name).startsWith(wanted);
  const byLabel = options.filter(({ label }) => starts(label));
  const byName = options.filter(
    ({ label, names }) => !starts(label) && names.some(starts),
  );
  return [...byLabel, ...byName].map(({ key, label }) => ({
    key,
    label,
    line: `${before}${sign}${label.replace(/\s/g, "")} `,
  }));
}
