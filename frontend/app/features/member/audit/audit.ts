import type { Entry, MemberId, Minor } from "../../../lib/client";
import { myEffect, spending } from "../../../lib/ledger";

export interface Audit {
  paid: Minor;
  share: Minor;
  sent: Minor;
  received: Minor;
  /** paid - share + sent - received. The same as the balance once all entries are loaded. */
  balance: Minor;
  /** Everything that names the member, with what it does to the balance. */
  lines: { entry: Entry; paid: Minor; share: Minor; effect: Minor }[];
}

/** Money back counts as negative, like everywhere else. */
export function audit(entries: readonly Entry[], member: MemberId): Audit {
  const result: Audit = {
    paid: 0,
    share: 0,
    sent: 0,
    received: 0,
    balance: 0,
    lines: [],
  };
  for (const entry of entries) {
    const effect = myEffect(entry, member);
    if (effect === null) continue;
    const sign = spending(entry);
    const paid = entry.paid[member] ?? 0;
    const share = entry.shares[member] ?? 0;
    result.paid += sign * paid;
    result.share += sign * share;
    if (entry.kind === "payment") {
      result.sent += paid;
      result.received += share;
    }
    result.balance += effect;
    result.lines.push({ entry, paid, share, effect });
  }
  return result;
}
