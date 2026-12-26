import type { Category, Entry, Group, MemberId, Minor } from "./client";
import { byNewest, membersOf } from "./domain/entry";
import { byAscii } from "./domain/ids";
import { fold } from "./fold";
import { type Filters, type Sort, spending } from "./ledger";

// Apart from `ledger.ts`, because the group page needs this only once somebody searches.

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
