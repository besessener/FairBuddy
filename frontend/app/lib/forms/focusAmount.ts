/**
 * "New expense" while its editor is open: the address stays the same, so nothing opens that would take the focus.
 * Without this it stays on the link, and the amount that somebody types is lost.
 */
export function focusAmount(): void {
  document.querySelector<HTMLElement>("[name=amount]")?.focus();
}
