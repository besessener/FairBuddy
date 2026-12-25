/** Smaller than on phones, as long as there is a mouse. */
export const TOOL =
  "inline-flex min-h-9 flex-none items-center justify-center gap-1.5 rounded-control border border-control-border bg-card px-3 text-small font-medium whitespace-nowrap pressable hover:bg-muted pointer-coarse:min-h-11";
export const TOOL_SET =
  "border-foreground bg-accent-soft font-semibold shadow-[inset_0_0_0_1px_var(--foreground)] hover:bg-accent-soft";
/** For `Button` and links that look like one. */
export const SMALL_BUTTON =
  "min-h-10 px-4 py-1.5 text-[0.9375rem] pointer-coarse:min-h-11";
export const SMALL_ICON = "size-9 pointer-coarse:size-11";
export const CARD = "rounded-card bg-card card-lift";

/** Columns that need room: the list decides by its own width. */
export const PAYER = "hidden @min-[52rem]/ledger:table-cell";
export const SPLIT = "hidden @min-[64rem]/ledger:table-cell";
export const EFFECT = "hidden @min-[40rem]/ledger:table-cell";
