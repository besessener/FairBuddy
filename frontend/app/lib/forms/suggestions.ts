import type {
  Category,
  Entry,
  EntryKind,
  Group,
  IsoDate,
  Split,
} from "../client";
import { byAscii } from "../domain/ids";
import { addDays } from "../domain/schedule";
import { fold } from "../ledger";
import { categoryOf } from "./categoryWords";
import {
  defaultSplit,
  type Draft,
  draftOfSplit,
  peopleOf,
  type Separator,
} from "./draft";

const RECENT_DAYS = 90;
const MOST = 5;

export interface Suggestion {
  title: string;
  category: Category;
  /** Null: the group's default. */
  split: Split | null;
}

const keyOf = (title: string) => fold(title).trim();

/** Only splits that also fit another amount and only people who are still here. */
function reusable(entry: Entry, group: Group): Split | null {
  const { split } = entry;
  const active = group.members.filter((member) => !member.archived);
  const isActive = (id: string) => active.some((member) => member.id === id);
  if (split.mode === "equal") {
    if (!split.members.every(isActive)) return null;
    // Whoever joined after that expense is in, like everybody new.
    const later = active.filter(
      ({ id }) => id > entry.id && !split.members.includes(id),
    );
    return {
      mode: "equal",
      members: [...split.members, ...later.map(({ id }) => id)],
    };
  }
  const isFixed = split.mode === "exact" || split.mode === "items";
  return isFixed || !Object.keys(split.values).every(isActive) ? null : split;
}

/**
 * Titles of this group, the most used of the last 90 days first, then the latest. `starters` fill up
 * the list of a group that is still new.
 */
export function suggestions(
  entries: Entry[],
  group: Group,
  { kind, title }: Pick<Draft, "kind" | "title">,
  today: IsoDate,
  starters: Suggestion[],
): Suggestion[] {
  const since = addDays(today, -RECENT_DAYS);
  const used = new Map<string, { latest: Entry; count: number }>();
  for (const entry of entries) {
    const key = keyOf(entry.title);
    if (key === "" || entry.kind !== (kind satisfies EntryKind)) continue;
    const known = used.get(key);
    const count = (known?.count ?? 0) + (entry.date >= since ? 1 : 0);
    const isLater = !known || byAscii(known.latest.date, entry.date) < 0;
    used.set(key, { latest: isLater ? entry : known.latest, count });
  }
  const own = [...used.values()]
    .sort((a, b) => b.count - a.count || byAscii(b.latest.date, a.latest.date))
    .map(({ latest }) => ({
      title: latest.title,
      category: latest.category ?? "other",
      split: reusable(latest, group),
    }));
  const extra = starters.filter((starter) => !used.has(keyOf(starter.title)));
  const typed = keyOf(title);
  return [...own, ...(kind === "expense" ? extra : [])]
    .filter((suggestion) => {
      const key = keyOf(suggestion.title);
      return key !== typed && key.includes(typed);
    })
    .slice(0, MOST);
}

/** Fills title and category, and the split unless somebody has already changed it. */
export function withSuggestion(
  draft: Draft,
  { title, category, split }: Suggestion,
  group: Group,
  separator: Separator,
): Draft {
  const people = peopleOf(draft, group).map(({ id }) => id);
  const next = { ...draft, title, category, categoryChosen: true };
  if (draft.splitChosen) return next;
  return {
    ...next,
    split: split
      ? draftOfSplit(split, draft.currency, people, separator)
      : defaultSplit(group, separator),
  };
}

/** What a typed title stands for: the category it had in this group before, else the one of its words. */
export function guessCategory(title: string, entries: Entry[]): Category {
  const key = keyOf(title);
  const before = entries.find(
    (entry) => entry.category !== null && keyOf(entry.title) === key,
  );
  return (key && before?.category) || categoryOf(title) || "other";
}
