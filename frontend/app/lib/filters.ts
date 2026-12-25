import type { Entry, Group } from "./client";
import type { Filters } from "./ledger";
import type { GroupUrl } from "./urls";

/** Only what is set, so that two equal filters are written the same way. */
export function filtersOf({ q, cat, by, from, to, kind }: GroupUrl): Filters {
  return JSON.parse(
    JSON.stringify({ q: q?.trim() || undefined, cat, by, from, to, kind }),
  );
}

export function isFiltered(filters: Filters): boolean {
  return Object.keys(filters).length > 0;
}

/** On or off, for several choices at once. An empty list is no filter. */
export function flip<V>(list: V[] = [], value: V): V[] | undefined {
  const next = list.includes(value)
    ? list.filter((other) => other !== value)
    : [...list, value];
  return next.length > 0 ? next : undefined;
}

/** People somebody can have paid with: everybody here, and who left but is still in the list. */
export function payersIn(
  group: Pick<Group, "members">,
  entries: Pick<Entry, "payers">[],
): Group["members"] {
  const paid = new Set(entries.flatMap(({ payers }) => Object.keys(payers)));
  return group.members.filter(({ id, archived }) => !archived || paid.has(id));
}
