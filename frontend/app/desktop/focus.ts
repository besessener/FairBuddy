import type { EntryId } from "../lib/client";

/** Titles of the ledger, from top to bottom. */
function titles(): HTMLElement[] {
  return [
    ...document.querySelectorAll<HTMLElement>("[data-entry] a[data-row]"),
  ];
}

const idOf = (element: Element | null | undefined) =>
  element?.closest<HTMLElement>("[data-entry]")?.dataset.entry ?? null;

/** The row that holds the focus. */
export function focusedRow(): EntryId | null {
  return idOf(document.activeElement);
}

/** False when the row is not on the screen, for example because of a filter. */
export function focusRow(id: EntryId): boolean {
  const title = titles().find((element) => idOf(element) === id);
  title?.focus();
  return title !== undefined;
}

/** From the focused row, else from the open one, else to the first. Returns where it went. */
export function stepRow(by: 1 | -1, open: EntryId | undefined): EntryId | null {
  const all = titles();
  const from = focusedRow() ?? open;
  const index = all.findIndex((element) => idOf(element) === from);
  const next = index === -1 ? all[0] : all[index + by];
  next?.focus();
  return idOf(next);
}

let isQuiet = false;

/** The panel changes next, and the focus stays where it is: on the row, or on "next entry". */
export function stayHere(): void {
  isQuiet = true;
}

/** The heading of the inspector, which a feature may have brought along. */
export function focusHeading(): void {
  const heading = document.querySelector<HTMLElement>("[data-panel] h2");
  heading?.setAttribute("tabindex", "-1");
  heading?.focus({ preventScroll: true });
}

/** Another panel is there. One that is only always there does not take the focus. */
export function enterPanel(takesFocus: boolean): void {
  if (takesFocus && !isQuiet) focusHeading();
  isQuiet = false;
}

/** When a panel closes or a row goes away, the focus goes to the given row, or at least not to the top of the page. */
export function leavePanel(row: EntryId | null | undefined): void {
  const { activeElement } = document;
  const isLost = !activeElement || activeElement === document.body;
  if (!isLost) return;
  if (row && focusRow(row)) return;
  document.querySelector<HTMLElement>("main h1")?.focus();
}
