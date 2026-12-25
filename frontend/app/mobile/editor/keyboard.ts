/** How much of the page an on-screen keyboard hides at the bottom, where it does not make the page smaller. */
export function hiddenBelow(
  pageHeight: number,
  view: Pick<VisualViewport, "height" | "offsetTop" | "scale"> | null,
): number {
  // Zoomed in, the visible part says nothing about a keyboard.
  if (!view || view.scale > 1.01) return 0;
  return Math.max(0, Math.round(pageHeight - view.height - view.offsetTop));
}

/** Text fields that bring the system keyboard. */
export function isTextField(target: EventTarget | null): boolean {
  if (target instanceof HTMLTextAreaElement) return true;
  return (
    target instanceof HTMLInputElement &&
    !["radio", "checkbox", "file", "date"].includes(target.type)
  );
}
