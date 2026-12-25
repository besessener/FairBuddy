import type {
  CurrencyCode,
  Entry,
  EntryId,
  Group,
  IsoDate,
  IsoTime,
  Member,
  MemberId,
  Minor,
  NewEntry,
  PaymentDetails,
  PaymentMethod,
} from "../../lib/client";
import { balanceOf, balancesOf } from "../../lib/balances";
import { addDays } from "../../lib/domain/schedule";
import { transfers } from "../../lib/domain/transfers";
import { paypalAsks } from "../../lib/payments/paypal";

export interface Pair {
  payer: MemberId;
  payee: MemberId;
}

/** In the order in which they are offered. */
export const METHODS = [
  "paypal",
  "bank",
  "cash",
  "other",
] as const satisfies PaymentMethod[];

/** Who can send or get money: everybody who has not left. */
export function payingMembers(group: Pick<Group, "members">): Member[] {
  return group.members.filter((member) => !member.archived);
}

/** What the payer should pay the payee now. 0: nothing is open between the two. */
export function openAmount(
  group: Pick<Group, "members">,
  { payer, payee }: Pair,
): Minor {
  const suggested = transfers(balancesOf(group)).find(
    ({ from, to }) => from === payer && to === payee,
  );
  if (suggested) return suggested.amount;
  const possible = Math.min(-balanceOf(group, payer), balanceOf(group, payee));
  return Math.max(possible, 0);
}

/** The larger half of an odd amount, so that two halves are enough. */
export function halfOf(amount: Minor): Minor {
  return (amount + (amount % 2)) / 2;
}

/** The server tells payment details only to somebody who owes, and only of somebody who gets money back. */
export function maySeeDetails(group: Group, { payer, payee }: Pair): boolean {
  const receiver = group.members.find(({ id }) => id === payee);
  return (
    payer === group.me &&
    balanceOf(group, payer) < 0 &&
    receiver !== undefined &&
    receiver.account &&
    receiver.balance > 0
  );
}

export function hasDetails(details: PaymentDetails | null): boolean {
  return Boolean(details?.paypal ?? details?.bank ?? details?.other);
}

/** The first way to pay that works for this amount, else cash. */
export function firstMethod(
  details: PaymentDetails | null,
  amount: Minor,
  currency: CurrencyCode,
): PaymentMethod {
  if (details?.paypal && paypalAsks(amount, currency) !== null) return "paypal";
  if (details?.bank) return "bank";
  return details?.other ? "other" : "cash";
}

const WARNING_DAYS = 7;

/** A payment like this one from the last days: it may be the same one. */
export function samePayment(
  entries: readonly Entry[],
  { payer, payee }: Pair,
  amount: Minor,
  today: IsoDate,
): Entry | null {
  const first = addDays(today, -WARNING_DAYS);
  return (
    entries.find(
      (entry) =>
        entry.kind === "payment" &&
        entry.date >= first &&
        entry.baseAmount === amount &&
        payer in entry.paid &&
        payee in entry.shares,
    ) ?? null
  );
}

/** Somebody else may have written new details, so whoever pays should ask. */
export function wasJustChanged(
  details: { updatedAt: IsoTime; changed: boolean } | null,
  today: IsoDate,
): boolean {
  return (
    details !== null &&
    details.changed &&
    details.updatedAt.slice(0, 10) >= addDays(today, -WARNING_DAYS)
  );
}

export function paymentEntry(payment: {
  id: EntryId;
  pair: Pair;
  amount: Minor;
  currency: CurrencyCode;
  date: IsoDate;
  method: PaymentMethod;
}): NewEntry {
  const { id, pair, amount, currency, date, method } = payment;
  return {
    id,
    kind: "payment",
    title: "",
    category: null,
    note: "",
    date,
    amount,
    currency,
    rate: null,
    baseAmount: amount,
    payers: { [pair.payer]: amount },
    split: { mode: "exact", values: { [pair.payee]: amount } },
    method,
  };
}

/** Groups of four, as on a bank card. */
export function spacedIban(iban: string): string {
  return iban.replace(/(.{4})(?=.)/g, "$1 ");
}

/** What stands before and after the number in a formatted amount, such as "€" or " €". */
export function affixes(formatted: string): { before: string; after: string } {
  const [, before = "", after = ""] =
    /^(\D*)\d(?:.*\d)?(\D*)$/.exec(formatted) ?? [];
  return { before, after };
}

/** The type size that keeps the amount in one line. */
export function amountSize(text: string): "large" | "medium" | "small" {
  if (text.length <= 7) return "large";
  return text.length <= 10 ? "medium" : "small";
}
