import type { SplitMode } from "../../lib/client";

/** How far a split is from adding up. `amount` is never below 0; the word says which way. */
export function statusOf(
  mode: SplitMode,
  left: number,
): { word: "fits" | "left" | "over"; amount: number; isPercent: boolean } {
  const isPercent = mode === "percent";
  if (left === 0) return { word: "fits", amount: 0, isPercent };
  return {
    word: left > 0 ? "left" : "over",
    amount: Math.abs(left),
    isPercent,
  };
}
