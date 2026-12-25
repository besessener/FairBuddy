import type { CurrencyCode, Entry, Group, Minor } from "../lib/client";
import { myEffect } from "../lib/ledger";

/** What fits into the usual 7 rem of a column with money, besides its padding. */
const USUAL = 6;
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

/** How many rem the two columns with money need on top of the usual, so that no amount runs into its neighbour. */
export function moneyRoom(
  entries: readonly Entry[],
  monthTotals: readonly Minor[],
  { currency, me }: Pick<Group, "currency" | "me">,
  format: (amount: Minor, currency: CurrencyCode, signed?: boolean) => string,
): number {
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
  const needed = Math.max(
    widest(base, currency),
    SMALL * widest(effects, currency, true),
    SMALL * widest(monthTotals, currency),
    ...[...foreign].map(
      ([own, list]) =>
        SMALLER *
        widest(
          list.map(({ amount }) => amount),
          own,
        ),
    ),
  );
  return Math.max(0, Math.ceil((needed - USUAL) * 4) / 4);
}
