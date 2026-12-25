import type { CurrencyCode, Entry, Group, Minor } from "../lib/client";
import { myEffect } from "../lib/ledger";

/** What fits into the usual 7 rem of a column with money, besides its padding. */
const USUAL = 6;
/** The least that such a column may have in a narrow list, and its padding there. */
const LEAST = 6;
const PADDING = 0.75;
/** Shares of the size of the amount: my part and the month, and the amount in its own currency. */
const SMALL = 0.93;
const SMALLER = 0.87;

/** About how wide an amount is in the bold type of the ledger, in rem. Measured, and rounded up. */
function widthOf(text: string): number {
  return [...text].reduce(
    (sum, sign) => sum + (/[\s.,’]/.test(sign) ? 0.27 : 0.63),
    0,
  );
}

/**
 * How many rem the two columns with money need on top of the usual, so that no amount runs into its neighbour,
 * how many more so that an amount in its own currency fits beside the other one, and all that they need where room is
 * short.
 */
export function moneyRoom(
  entries: readonly Entry[],
  monthTotals: readonly Minor[],
  { currency, me }: Pick<Group, "currency" | "me">,
  format: (amount: Minor, currency: CurrencyCode, signed?: boolean) => string,
): { room: number; own: number; narrow: number } {
  // Only the largest and the smallest are written out, because formatting a thousand amounts takes a while.
  const widest = (
    amounts: Iterable<Minor>,
    own: CurrencyCode,
    signed = false,
  ) => {
    let [least, most] = [0, 0];
    for (const amount of amounts) {
      if (amount < least) least = amount;
      if (amount > most) most = amount;
    }
    return Math.max(
      ...[least, most].map((amount) => widthOf(format(amount, own, signed))),
    );
  };
  const base = entries.map(({ kind, baseAmount }) =>
    kind === "refund" ? -baseAmount : baseAmount,
  );
  const effects = entries.map((entry) => myEffect(entry, me) ?? 0);
  const foreign = Map.groupBy(
    entries.filter((entry) => entry.currency !== currency),
    (entry) => entry.currency,
  );
  const own = Math.max(
    0,
    ...[...foreign].map(
      ([currency, list]) =>
        SMALLER *
        widest(
          list.map(({ amount }) => amount),
          currency,
        ),
    ),
  );
  const needed = Math.max(
    own,
    widest(base, currency),
    SMALL * widest(effects, currency, true),
    SMALL * widest(monthTotals, currency),
  );
  const quarters = (rem: number) => Math.max(0, Math.ceil(rem * 4) / 4);
  return {
    room: quarters(needed - USUAL),
    own: quarters(own),
    narrow: Math.max(LEAST, quarters(needed + PADDING)),
  };
}
