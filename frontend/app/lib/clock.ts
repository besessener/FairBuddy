import type { IsoDate } from "./client";

let current: (() => number) | null = null;

/** Milliseconds since 1970, from the clock set by the demo or a test, else from the device. */
export function now(): number {
  return current ? current() : Date.now();
}

/** Null goes back to the device's clock. */
export function setClock(clock: (() => number) | null): void {
  current = clock;
}

/** The day on the user's calendar: the default date in the editor. */
export function todayLocal(): IsoDate {
  const date = new Date(now());
  const local = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  return new Date(local).toISOString().slice(0, 10);
}

/** The day schedules and limits count with, the same for everyone. */
export function todayUtc(): IsoDate {
  return new Date(now()).toISOString().slice(0, 10);
}
