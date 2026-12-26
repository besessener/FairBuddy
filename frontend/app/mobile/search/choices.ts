export const SORTS = ["-date", "date", "-amount", "amount"] as const;
export type ListSort = (typeof SORTS)[number];

/** Orders the desktop has in addition fall back to the usual one. */
export function sortOf(text: string | undefined): ListSort {
  return SORTS.find((sort) => sort === text) ?? "-date";
}
