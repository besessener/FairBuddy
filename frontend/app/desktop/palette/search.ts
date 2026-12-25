import { fold } from "../../lib/ledger";

/** 0 starts like the words, 1 has a word that does, 2 has them somewhere. Null: does not fit. */
export function rank(query: string, text: string): 0 | 1 | 2 | null {
  const wanted = fold(query.trim());
  const found = fold(text);
  if (!found.includes(wanted)) return null;
  if (found.startsWith(wanted)) return 0;
  return found.includes(` ${wanted}`) ? 1 : 2;
}

/** The best ones first, else in the order they came. */
export function best<I>(
  query: string,
  items: readonly I[],
  textOf: (item: I) => string,
  limit = Infinity,
): I[] {
  return items
    .map((item) => ({ item, rank: rank(query, textOf(item)) }))
    .filter((found) => found.rank !== null)
    .sort((a, b) => a.rank! - b.rank!)
    .slice(0, limit)
    .map(({ item }) => item);
}

/** Up and down through `count` results, around the ends. */
export function move(index: number, key: string, count: number): number | null {
  if (count === 0) return null;
  switch (key) {
    case "ArrowDown":
      return (index + 1) % count;
    case "ArrowUp":
      return (index - 1 + count) % count;
    case "PageDown":
      return count - 1;
    case "PageUp":
      return 0;
    default:
      return null;
  }
}
