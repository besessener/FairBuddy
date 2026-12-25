import type { Entry, EntryInput, MemberId } from "../../../lib/client";
import { byAscii } from "../../../lib/domain/ids";

/** Who paid, in an order that never changes. */
export function payersOf({ payers }: Pick<EntryInput, "payers">): MemberId[] {
  return Object.keys(payers).sort(byAscii);
}

/** Who a payment went to. */
export function receiverOf({
  shares,
}: Pick<Entry, "shares">): MemberId | undefined {
  return Object.keys(shares)[0];
}
