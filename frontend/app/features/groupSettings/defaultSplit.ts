import type { DefaultSplit, MemberId, PerMember } from "../../lib/client";
import { fillRest } from "../../lib/domain/split";
import { parsePercent } from "../../lib/forms/amount";

const ALL = 10_000;

export interface SplitChoice {
  mode: DefaultSplit["mode"];
  shares: PerMember<number>;
  /** Only what was typed. The other rows share the rest. */
  percents: PerMember<string>;
}

/** The last percentage is left open, so that it follows when another one changes. */
export function choiceOf(
  split: DefaultSplit,
  members: readonly MemberId[],
  percentText: (points: number) => string,
): SplitChoice {
  return {
    mode: split.mode,
    shares: Object.fromEntries(
      members.map((id) => [
        id,
        split.mode === "shares" ? (split.values[id] ?? 0) : 1,
      ]),
    ),
    percents:
      split.mode === "percent"
        ? Object.fromEntries(
            members
              .slice(0, -1)
              .map((id) => [id, percentText(split.values[id] ?? 0)]),
          )
        : {},
  };
}

/** `split` is null while it does not add up. `left`: basis points missing, below 0 when it is too much. */
export function resolve(
  choice: SplitChoice,
  members: readonly MemberId[],
): {
  split: DefaultSplit | null;
  percents: PerMember<number>;
  left: number;
} {
  const typed: PerMember<number> = {};
  let isReadable = true;
  for (const id of members) {
    const text = choice.percents[id]?.trim();
    if (!text) continue;
    const points = parsePercent(text);
    if (points === null) isReadable = false;
    else typed[id] = points;
  }
  const others = members.filter((id) => !choice.percents[id]?.trim());
  const { values: percents, left } = fillRest(ALL, typed, others, 0);

  const splits: Record<DefaultSplit["mode"], DefaultSplit | null> = {
    equal: { mode: "equal" },
    shares: Object.values(choice.shares).some((count) => count > 0)
      ? { mode: "shares", values: choice.shares }
      : null,
    percent:
      isReadable && left === 0 ? { mode: "percent", values: percents } : null,
  };
  return { split: splits[choice.mode], percents, left: isReadable ? left : 0 };
}
