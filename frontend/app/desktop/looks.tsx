/** Smaller than on phones, as long as there is a mouse. */
export const SMALL = "min-h-9 pointer-coarse:min-h-11";
export const SMALL_ICON = "size-9 pointer-coarse:size-11";

/** Columns that need room: the list decides by its own width. */
export const SPLIT = "hidden @min-[64rem]/ledger:table-cell";
export const EFFECT = "hidden @min-[30rem]/ledger:table-cell";
/** The name of who paid. In a narrow list only the face shows. */
export const PAYER = "@max-[42rem]/ledger:sr-only";
/**
 * Tick boxes and menus wait in the margin until the mouse or the focus is near, or somebody has begun to pick.
 * `isolate` spares the browser a new layout of the whole table when they appear.
 */
export const QUIET =
  "isolate opacity-0 focus-visible:opacity-100 pointer-coarse:opacity-100 group-data-picking/table:opacity-100";
/** The same for what belongs to a row, which is the `group/row`. */
export const QUIET_ROW = `${QUIET} group-focus-within/row:opacity-100 group-hover/row:opacity-100`;
/** A field that is a whole line of the page: the line below it shows the focus. */
export const LINE_FIELD =
  "w-full bg-transparent text-ellipsis focus-visible:mark-below focus-visible:outline-hidden";
