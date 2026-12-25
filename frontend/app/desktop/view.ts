import type { IsoDate } from "../lib/client";
import type { Filters, Sort } from "../lib/ledger";

export type Column = "date" | "title" | "payer" | "amount";
const COLUMNS: readonly string[] = ["date", "title", "payer", "amount"];
const NEWEST: Sort = "-date";

export const NO_FILTERS = {
  q: undefined,
  cat: undefined,
  by: undefined,
  from: undefined,
  to: undefined,
  kind: undefined,
} satisfies Filters;

export function sortOf(text: string | undefined): Sort {
  return COLUMNS.includes(text?.replace(/^-/, "") ?? "")
    ? (text as Sort)
    : NEWEST;
}

export function directionOf(
  sort: Sort,
  column: Column,
): "ascending" | "descending" | undefined {
  if (sort === column) return "ascending";
  return sort === `-${column}` ? "descending" : undefined;
}

/** The first click gives the useful direction, the next ones turn it around. */
export function nextSort(sort: Sort, column: Column): Sort {
  const first: Sort =
    column === "date" || column === "amount" ? `-${column}` : column;
  if (!directionOf(sort, column)) return first;
  return sort === column ? `-${column}` : column;
}

/** What goes into the address: nothing while it is the usual order. */
export function sortParam(sort: Sort): string | undefined {
  return sort === NEWEST ? undefined : sort;
}

export type Period = "thisMonth" | "lastMonth" | "thisYear";

export function periods(
  today: IsoDate,
): Record<Period, { from: IsoDate; to: IsoDate }> {
  const [year, month] = today.split("-").map(Number) as [number, number];
  const day = (m: number, d: number) =>
    new Date(Date.UTC(year, m, d)).toISOString().slice(0, 10);
  return {
    thisMonth: { from: day(month - 1, 1), to: day(month, 0) },
    lastMonth: { from: day(month - 2, 1), to: day(month - 1, 0) },
    thisYear: { from: `${year}-01-01`, to: `${year}-12-31` },
  };
}

/** The period these dates name, `any` without dates, else `custom`. */
export function periodOf(
  { from, to }: Pick<Filters, "from" | "to">,
  today: IsoDate,
): Period | "any" | "custom" {
  if (!from && !to) return "any";
  const named = Object.entries(periods(today)).find(
    ([, period]) => period.from === from && period.to === to,
  );
  return (named?.[0] as Period | undefined) ?? "custom";
}
