import type { GroupId, Minor, PaymentMethod } from "../../lib/client";
import type { Pair } from "./settle";

/** Money that somebody went off to send. Neither names nor payment details are kept. */
export interface Sent extends Pair {
  group: GroupId;
  amount: Minor;
  method: PaymentMethod;
}

const KEY = "fairbuddy.sent";

/** Storage can be switched off; then the question is not asked after a reload. */
export function keepSent(sent: Sent | null): void {
  try {
    if (sent) sessionStorage.setItem(KEY, JSON.stringify(sent));
    else sessionStorage.removeItem(KEY);
  } catch {
    // Nothing depends on it.
  }
}

export function readSent(group: GroupId, { payer, payee }: Pair): Sent | null {
  try {
    const sent = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as Sent;
    return sent?.group === group && sent.payer === payer && sent.payee === payee
      ? sent
      : null;
  } catch {
    return null;
  }
}
