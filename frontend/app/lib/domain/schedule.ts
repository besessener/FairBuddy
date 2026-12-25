import type { EntryId, IsoDate, RuleId, RuleInterval } from "../client";
import { seed, toBase32 } from "./ids";

export function addDays(date: IsoDate, days: number): IsoDate {
  return new Date(Date.parse(date) + days * 86_400_000)
    .toISOString()
    .slice(0, 10);
}

/** Due date number `k` >= 0. Always counted from `start`, so the 31st comes back after a short month. */
export function occurrence(
  start: IsoDate,
  every: RuleInterval,
  k: number,
): IsoDate {
  if (every === "week") return addDays(start, 7 * k);
  const year = Number(start.slice(0, 4));
  const month = Number(start.slice(5, 7)) - 1 + (every === "year" ? 12 * k : k);
  const lastDay = new Date(Date.UTC(year, month + 1, 0));
  const day = Math.min(Number(start.slice(8)), lastDay.getUTCDate());
  return new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10);
}

/** The same id for everyone who creates this occurrence. */
export function occurrenceId(rule: RuleId, k: number, due: IsoDate): EntryId {
  const turn = (seed(rule) + k) % 1024;
  return (
    toBase32(BigInt(Date.parse(due)), 10) +
    rule.slice(10, 24) +
    toBase32(BigInt(turn), 2)
  );
}
