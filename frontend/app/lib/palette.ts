/** Lets the search button of the sidebar open the palette, which `desktop/` renders. */
const listeners = new Set<() => void>();

export function openPalette(): void {
  listeners.forEach((listener) => listener());
}

export function onOpenPalette(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
