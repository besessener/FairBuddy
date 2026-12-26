import type { EntryId } from "../lib/client";

export interface Selection {
  /** The filter it was made with: nobody deletes rows they cannot see. */
  view: string;
  ids: readonly EntryId[];
  /** Where a range starts. */
  anchor: EntryId | null;
}

export const NOTHING: Selection = { view: "", ids: [], anchor: null };

/** Only what is on the list of this view. */
export function visible(
  selection: Selection,
  view: string,
  rows: readonly EntryId[],
): Selection {
  if (selection.view !== view) return { ...NOTHING, view };
  const shown = new Set(rows);
  const ids = selection.ids.filter((id) => shown.has(id));
  return ids.length === selection.ids.length
    ? selection
    : { ...selection, ids };
}

export function toggle(selection: Selection, id: EntryId): Selection {
  const { ids } = selection;
  return {
    ...selection,
    ids: ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id],
    anchor: id,
  };
}

/** From the last row that was clicked to this one, added to what is selected. */
export function extend(
  selection: Selection,
  id: EntryId,
  rows: readonly EntryId[],
): Selection {
  const start = rows.indexOf(selection.anchor ?? "");
  const end = rows.indexOf(id);
  if (start === -1 || end === -1) return toggle(selection, id);
  const range = rows.slice(Math.min(start, end), Math.max(start, end) + 1);
  return {
    ...selection,
    ids: [...new Set([...selection.ids, ...range])],
    anchor: id,
  };
}

export function toggleAll(
  selection: Selection,
  rows: readonly EntryId[],
): Selection {
  return {
    ...selection,
    ids: selection.ids.length === rows.length ? [] : [...rows],
    anchor: null,
  };
}

/** The row to go to when `gone` disappears: the next one that stays, else the one before. */
export function neighbour(
  rows: readonly EntryId[],
  gone: readonly EntryId[],
): EntryId | null {
  const last = rows.findLastIndex((id) => gone.includes(id));
  const stays = (id: EntryId) => !gone.includes(id);
  return (
    rows.slice(last + 1).find(stays) ??
    rows.slice(0, last + 1).findLast(stays) ??
    null
  );
}
