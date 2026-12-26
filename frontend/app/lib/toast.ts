export interface Toast {
  id: number;
  text: string;
  undo?: () => void;
  tone: "info" | "error";
}

const DURATION = 8000;

const listeners = new Set<() => void>();
let toast: Toast | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let count = 0;

function show(next: Toast | null): void {
  toast = next;
  clearTimeout(timer);
  if (toast?.tone === "info") startToastClock();
  listeners.forEach((listener) => listener());
}

/** One at a time: a new toast replaces the last. Errors stay until they are closed. */
export function showToast({
  tone = "info",
  ...rest
}: {
  text: string;
  undo?: () => void;
  tone?: "info" | "error";
}): void {
  count += 1;
  show({ id: count, tone, ...rest });
}

export function closeToast(): void {
  show(null);
}

/** Somebody goes on to another screen: what was only said is over. Errors and what can be undone stay. */
export function passToast(): void {
  if (toast?.tone === "info" && !toast.undo) closeToast();
}

/** False when there is nothing to undo. */
export function undoToast(): boolean {
  const undo = toast?.undo;
  if (!undo) return false;
  closeToast();
  undo();
  return true;
}

/** While the pointer or the focus is on the toast. */
export function stopToastClock(): void {
  clearTimeout(timer);
}

export function startToastClock(): void {
  clearTimeout(timer);
  if (toast?.tone === "info") timer = setTimeout(closeToast, DURATION);
}

export function getToast(): Toast | null {
  return toast;
}

export function subscribeToast(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
