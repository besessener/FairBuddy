export interface Announcement {
  polite: string;
  urgent: string;
}

const EMPTY: Announcement = { polite: "", urgent: "" };

const listeners = new Set<() => void>();
let current = EMPTY;

function set(next: Announcement): void {
  current = next;
  listeners.forEach((listener) => listener());
}

/** Says a text to screen readers. The same text twice in a row is said twice. */
export function announce(text: string, urgent = false): void {
  const field = urgent ? "urgent" : "polite";
  const again = current[field] === text;
  set({ ...EMPTY, [field]: again ? `${text}\u00a0` : text });
}

/** Before the live region moves in the page, so it does not repeat the last text. */
export function clearAnnouncement(): void {
  if (current !== EMPTY) set(EMPTY);
}

export function getAnnouncement(): Announcement {
  return current;
}

export function subscribeAnnouncement(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
