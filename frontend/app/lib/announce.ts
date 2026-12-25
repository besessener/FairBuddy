export interface Announcement {
  polite: string;
  urgent: string;
}

const SILENT: Announcement = { polite: "", urgent: "" };
const FORGET_AFTER_MS = 3000;

const listeners = new Set<() => void>();
let current = SILENT;
let said = SILENT;
let timer: ReturnType<typeof setTimeout> | undefined;

function set(next: Announcement): void {
  current = next;
  listeners.forEach((listener) => listener());
}

/** Says a text to screen readers. The same text twice in a row is said twice. */
export function announce(text: string, urgent = false): void {
  const field = urgent ? "urgent" : "polite";
  const again = current[field] === text;
  set({ ...SILENT, [field]: again ? `${text}\u00a0` : text });
  clearTimeout(timer);
  timer = setTimeout(() => set(SILENT), FORGET_AFTER_MS);
}

export function getAnnouncement(): Announcement {
  return current;
}

/**
 * What a live region says now. Each text only once: a dialog that opens or closes brings a new region,
 * which would read the last text again.
 */
export function sayAnnouncement(): Announcement {
  if (said === current) return SILENT;
  said = current;
  return current;
}

export function subscribeAnnouncement(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
