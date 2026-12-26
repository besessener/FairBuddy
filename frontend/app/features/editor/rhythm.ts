import type { IsoDate, RuleInterval } from "../../lib/client";
import { nextDue } from "../../lib/data/recurring";
import { addDays } from "../../lib/domain/schedule";
import type { Draft } from "../../lib/forms/draft";
import type { Language } from "../../lib/i18n/core";

type Key = "everyWeek" | "everyMonth" | "everyMonthLast" | "everyYear";

const SUFFIX: Record<string, string> = { one: "st", two: "nd", few: "rd" };

/** "31st" and "31.": the German day already carries its full stop. */
function dayNumber(date: IsoDate, language: Language): string {
  const day = Number(date.slice(8));
  if (language === "de") return `${day}.`;
  const rule = new Intl.PluralRules("en", { type: "ordinal" }).select(day);
  return `${day}${SUFFIX[rule] ?? "th"}`;
}

/** When a rule comes back, as the key of a sentence and what goes into it. */
export function rhythm(
  every: RuleInterval,
  start: IsoDate,
  language: Language,
): { key: Key; values: { day: string; date: string } } {
  const inWords = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(language, { ...options, timeZone: "UTC" }).format(
      new Date(start),
    );
  const date = inWords({ day: "numeric", month: "long" });
  if (every === "week")
    return {
      key: "everyWeek",
      values: { day: inWords({ weekday: "long" }), date },
    };
  if (every === "year") return { key: "everyYear", values: { day: "", date } };
  return {
    key: Number(start.slice(8)) > 28 ? "everyMonthLast" : "everyMonth",
    values: { day: dayNumber(start, language), date },
  };
}

/** When the next one comes. For an expense that is there already, the past is not filled in. Null: never again. */
export function nextOf(
  { date, repeat, stored }: Pick<Draft, "date" | "repeat" | "stored">,
  today: IsoDate,
): IsoDate | null {
  if (!repeat) return null;
  const after = addDays(date, 1);
  const from = stored && today > after ? today : after;
  return nextDue({ start: date, ...repeat }, from)?.day ?? null;
}
