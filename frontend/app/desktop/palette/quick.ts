import type { Entry, EntryInput, Group, IsoDate } from "../../lib/client";
import {
  type Draft,
  newDraft,
  resolve,
  type Separator,
} from "../../lib/forms/draft";
import type { QuickAdd } from "../../lib/forms/quickAdd";
import { guessCategory } from "../../lib/forms/suggestions";

/** What the editor starts with. */
export function presetOf(quick: QuickAdd, entries: Entry[]): Partial<Draft> {
  const { title, amount, currency, date, payer, category } = quick;
  return {
    title,
    amount,
    currency,
    ...(date && { date }),
    category: category ?? guessCategory(title, entries),
    categoryChosen: category !== null,
    ...(payer && { payers: { by: "one", member: payer } }),
  };
}

/** Null: somebody has to look at it first. */
export function entryOf(
  quick: QuickAdd,
  group: Group,
  entries: Entry[],
  { today, separator }: { today: IsoDate; separator: Separator },
): { id: string; input: EntryInput } | null {
  if (!quick.clear) return null;
  const draft = {
    ...newDraft(group, today, null, separator),
    ...presetOf(quick, entries),
  };
  const { input } = resolve(draft, group);
  return input && { id: draft.id, input };
}
