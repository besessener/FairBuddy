import type {
  Category,
  Entry,
  Group,
  IsoDate,
  MemberId,
  Minor,
} from "./client";
import { todayLocal } from "./clock";
import { divideRounded } from "./domain/convert";
import { byAscii } from "./domain/ids";
import { CATEGORIES } from "./domain/limits";
import { byMonth, filterEntries, spending, totals } from "./ledger";

/** Payments never count, money back reduces. Everything is in the group's currency. */
export interface Insights {
  spent: Minor;
  /** Mine. */
  share: Minor;
  /** By me. */
  paid: Minor;
  /** `spent` per day of the range; days that are still to come do not count. */
  perDay: Minor;
  /** Oldest first, months without expenses in between included. */
  months: { month: string; total: Minor }[];
  /** Largest first, only what is not 0. */
  categories: { category: Category; total: Minor }[];
  /** Who paid most first; everyone who paid or used something. */
  people: { member: MemberId; paid: Minor; share: Minor }[];
  /** The five largest expenses. */
  largest: Entry[];
}

const LARGEST = 5;

function nextMonth(month: string): string {
  const [year, number] = month.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(year, number, 1)).toISOString().slice(0, 7);
}

function monthTotals(entries: Entry[]): Insights["months"] {
  const known = byMonth(entries).sort((a, b) => byAscii(a.month, b.month));
  const out: Insights["months"] = [];
  for (const { month, total } of known) {
    for (
      let last = out.at(-1);
      last && nextMonth(last.month) < month;
      last = out.at(-1)
    ) {
      out.push({ month: nextMonth(last.month), total: 0 });
    }
    out.push({ month, total });
  }
  return out;
}

/** Days from the first to the last one that counts, both included. */
function daysIn(
  entries: Entry[],
  range: { from?: IsoDate; to?: IsoDate },
): number {
  const dates = entries.map((entry) => entry.date).sort();
  const first = range.from ?? dates[0] ?? todayLocal();
  const lastEntry = dates.at(-1) ?? first;
  const reached = [todayLocal(), lastEntry].sort().at(-1) as IsoDate;
  const last =
    range.to === undefined ? lastEntry : [range.to, reached].sort()[0];
  return Math.max(
    1,
    (Date.parse(last as IsoDate) - Date.parse(first)) / 86_400_000 + 1,
  );
}

export function insights(
  entries: Entry[],
  group: Group,
  range: { from?: IsoDate; to?: IsoDate },
): Insights {
  const counted = filterEntries(
    entries,
    { ...range, kind: ["expense", "refund"] },
    group,
    () => "",
  );
  const sum = totals(counted, group.me);
  const categories = CATEGORIES.map((category) => ({
    category,
    total: counted
      .filter((entry) => entry.category === category)
      .reduce((all, entry) => all + spending(entry) * entry.baseAmount, 0),
  }));
  const people = group.members.map(({ id }) => {
    const { paid, share } = totals(counted, id);
    return { member: id, paid, share };
  });
  return {
    ...sum,
    perDay: Number(
      divideRounded(BigInt(sum.spent), BigInt(daysIn(counted, range))),
    ),
    months: monthTotals(counted),
    categories: categories
      .filter(({ total }) => total !== 0)
      .sort((a, b) => b.total - a.total),
    people: people
      .filter(({ paid, share }) => paid !== 0 || share !== 0)
      .sort((a, b) => b.paid - a.paid),
    largest: counted
      .filter((entry) => entry.kind === "expense")
      .sort(
        (a, b) =>
          b.baseAmount - a.baseAmount ||
          byAscii(b.date, a.date) ||
          byAscii(b.id, a.id),
      )
      .slice(0, LARGEST),
  };
}
