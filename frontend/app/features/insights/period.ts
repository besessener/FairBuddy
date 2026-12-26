import type { IsoDate, Minor } from "../../lib/client";

export const PERIODS = ["all", "month", "last", "year"] as const;
export type Period = (typeof PERIODS)[number];

export interface Range {
  from?: IsoDate;
  to?: IsoDate;
}

/** First and last day of `YYYY-MM`. */
export function monthRange(month: string): Required<Range> {
  const [year, number] = month.split("-").map(Number) as [number, number];
  const last = new Date(Date.UTC(year, number, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${last}` };
}

export function periodRange(period: Period, today: IsoDate): Range {
  const [year, month] = [today.slice(0, 4), today.slice(0, 7)];
  switch (period) {
    case "all":
      return {};
    case "month":
      return monthRange(month);
    case "last": {
      const before = new Date(Date.parse(`${month}-01`) - 86_400_000);
      return monthRange(before.toISOString().slice(0, 7));
    }
    case "year":
      return { from: `${year}-01-01`, to: `${year}-12-31` };
  }
}

/** Length of a bar in percent of the longest. More money back than spent has none. */
export function barLength(value: Minor, all: Minor[]): number {
  if (value <= 0) return 0;
  return Math.max(1, (value / Math.max(...all)) * 100);
}

/** Whole percent of what was spent; null when money back leaves nothing to compare with. */
export function shareOf(part: Minor, all: Minor): number | null {
  return all > 0 && part > 0 ? Math.round((part / all) * 100) : null;
}
