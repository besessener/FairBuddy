import type {
  Category,
  Entry,
  EntryKind,
  Group,
  IsoDate,
  MemberId,
  Minor,
} from "./client";
import { byNewest, membersOf } from "./domain/entry";
import { byAscii } from "./domain/ids";

export interface Filters {
  q?: string;
  cat?: Category[];
  /** Entries this member paid, alone or with others. */
  by?: MemberId;
  from?: IsoDate;
  to?: IsoDate;
  kind?: EntryKind[];
}
export type Sort =
  | "date"
  | "-date"
  | "amount"
  | "-amount"
  | "title"
  | "-title"
  | "payer"
  | "-payer";

/** Lower case without accents, so that "cafe" finds "Café". */
export function fold(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function namesOf(group: Group): Map<MemberId, string> {
  return new Map(group.members.map(({ id, name }) => [id, name]));
}

/**
 * Every word of the search must appear in the title, note, category, items or in the name of who paid. The others are
 * left out: in a group that splits equally, any name would find everything. A payment has two sides, and both count.
 */
export function filterEntries(
  entries: Entry[],
  filters: Filters,
  group: Group,
  categoryName: (category: Category) => string,
): Entry[] {
  const { q = "", cat = [], by, from, to, kind = [] } = filters;
  const words = fold(q).split(/\s+/).filter(Boolean);
  const names = namesOf(group);
  const textOf = (entry: Entry) =>
    fold(
      [
        entry.title,
        entry.note,
        entry.category ? categoryName(entry.category) : "",
        ...(entry.split.mode === "items"
          ? entry.split.items.map((item) => item.name)
          : []),
        ...(entry.kind === "payment"
          ? membersOf(entry)
          : Object.keys(entry.payers)
        ).map((id) => names.get(id) ?? ""),
      ].join("\n"),
    );
  return entries.filter((entry) => {
    if (
      cat.length > 0 &&
      (entry.category === null || !cat.includes(entry.category))
    )
      return false;
    if (kind.length > 0 && !kind.includes(entry.kind)) return false;
    if (by !== undefined && !(by in entry.payers)) return false;
    if (
      (from !== undefined && entry.date < from) ||
      (to !== undefined && entry.date > to)
    )
      return false;
    if (words.length === 0) return true;
    const text = textOf(entry);
    return words.every((word) => text.includes(word));
  });
}

/** Money that was spent: payments do not count, money back reduces. */
export function spending(entry: Pick<Entry, "kind">): 1 | 0 | -1 {
  if (entry.kind === "payment") return 0;
  return entry.kind === "refund" ? -1 : 1;
}

/** Equal rows stay in the order of the list, the newest first. */
export function sortEntries(
  entries: Entry[],
  sort: Sort,
  group: Group,
): Entry[] {
  const names = namesOf(group);
  const payer = (entry: Entry) =>
    Object.keys(entry.payers)
      .sort(byAscii)
      .map((id) => names.get(id) ?? "")
      .join(", ");
  const text = (a: string, b: string) =>
    a.localeCompare(b, undefined, { sensitivity: "base", numeric: true });
  const orders: Record<string, (a: Entry, b: Entry) => number> = {
    date: (a, b) => -byNewest(a, b),
    amount: (a, b) => a.baseAmount - b.baseAmount,
    title: (a, b) => text(a.title, b.title),
    payer: (a, b) => text(payer(a), payer(b)),
  };
  const order = orders[sort.replace("-", "")] ?? byNewest;
  const sign = sort.startsWith("-") ? -1 : 1;
  return [...entries].sort((a, b) => sign * order(a, b) || byNewest(a, b));
}

/** Entries by `YYYY-MM` in the order they come, each month with what was spent in it. */
export function byMonth(
  entries: Entry[],
): { month: string; total: Minor; entries: Entry[] }[] {
  const months = new Map<
    string,
    { month: string; total: Minor; entries: Entry[] }
  >();
  for (const entry of entries) {
    const month = entry.date.slice(0, 7);
    const group = months.get(month) ?? { month, total: 0, entries: [] };
    group.total += spending(entry) * entry.baseAmount;
    group.entries.push(entry);
    months.set(month, group);
  }
  return [...months.values()];
}

export interface Section {
  /** `YYYY-MM`. Null: not in order of time, so there are no months. */
  month: string | null;
  total: Minor;
  entries: Entry[];
}

/** The first `limit` rows by month. Each month keeps the total of all its rows. */
export function sectionsOf(
  entries: Entry[],
  sort: Sort,
  limit: number,
): Section[] {
  if (!sort.endsWith("date"))
    return entries.length > 0
      ? [{ month: null, total: 0, entries: entries.slice(0, limit) }]
      : [];
  const sections: Section[] = [];
  let room = limit;
  for (const section of byMonth(entries)) {
    if (room <= 0) break;
    sections.push({ ...section, entries: section.entries.slice(0, room) });
    room -= section.entries.length;
  }
  return sections;
}

/** Totals of the result line, in the group's currency. */
export function totals(
  entries: Entry[],
  me: MemberId,
): { spent: Minor; share: Minor; paid: Minor } {
  const sum = { spent: 0, share: 0, paid: 0 };
  for (const entry of entries) {
    const sign = spending(entry);
    sum.spent += sign * entry.baseAmount;
    sum.share += sign * (entry.shares[me] ?? 0);
    sum.paid += sign * (entry.paid[me] ?? 0);
  }
  return sum;
}

/** What the entry does to my balance. Null: I have nothing to do with it. */
export function myEffect(entry: Entry, me: MemberId): Minor | null {
  const paid = entry.paid[me];
  const share = entry.shares[me];
  if (paid === undefined && share === undefined) return null;
  return (entry.kind === "refund" ? -1 : 1) * ((paid ?? 0) - (share ?? 0));
}
