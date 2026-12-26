import type { Entry, EntryInput, MemberId } from "../../../lib/client";
import { byAscii } from "../../../lib/domain/ids";

/** Who paid, in an order that never changes. */
export function payersOf({ payers }: Pick<EntryInput, "payers">): MemberId[] {
  return Object.keys(payers).sort(byAscii);
}

/** Who paid, for the keys of the texts: me alone, me with others, or somebody else. */
export function whoPaid(
  entry: Pick<EntryInput, "payers">,
  me: MemberId,
): { who: "" | "Me" | "Us"; first: MemberId | undefined; others: number } {
  const [any, ...rest] = payersOf(entry);
  const others = rest.length;
  if (!(me in entry.payers)) return { who: "", first: any, others };
  return { who: others > 0 ? "Us" : "Me", first: me, others };
}

/** Who a payment went to. */
export function receiverOf({
  shares,
}: Pick<Entry, "shares">): MemberId | undefined {
  return Object.keys(shares)[0];
}
