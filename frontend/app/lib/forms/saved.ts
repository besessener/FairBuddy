import type { EntryId } from "../client";

/** The entry that was saved last, until the list has shown it. */
let saved: EntryId | null = null;
const listeners = new Set<() => void>();

export function markSaved(entry: EntryId | null): void {
  saved = entry;
  listeners.forEach((listener) => listener());
}

export function getSaved(): EntryId | null {
  return saved;
}

export function subscribeSaved(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
