import type { Entry, EntryId } from "../../lib/client";
import type { Filters } from "../../lib/ledger";

export const FIRST_ROWS = 40;
export const MORE_ROWS = 100;

/** How many things are set besides the text. A period counts once. */
export function countFilters({ cat, by, from, to, kind }: Filters): number {
  return [cat?.length, by, from ?? to, kind?.length].filter(Boolean).length;
}

/** Enough rows that an entry is among them, wherever it is. */
export function rowsFor(
  limit: number,
  entries: Pick<Entry, "id">[],
  shown: EntryId | null,
): number {
  const index = entries.findIndex((entry) => entry.id === shown);
  return Math.max(limit, index + 1);
}
