import type {
  Category,
  Entry,
  EntryKind,
  IsoDate,
  MemberId,
  Minor,
} from "./client";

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

/** Money that was spent: payments do not count, money back reduces. */
export function spending(entry: Pick<Entry, "kind">): 1 | 0 | -1 {
  if (entry.kind === "payment") return 0;
  return entry.kind === "refund" ? -1 : 1;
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

/** What the entry does to my balance. Null: I have nothing to do with it. */
export function myEffect(entry: Entry, me: MemberId): Minor | null {
  const paid = entry.paid[me];
  const share = entry.shares[me];
  if (paid === undefined && share === undefined) return null;
  return (entry.kind === "refund" ? -1 : 1) * ((paid ?? 0) - (share ?? 0));
}
