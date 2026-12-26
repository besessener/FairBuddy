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
import { paypalAsks, paypalUrl } from "../../lib/payments/paypal";
import type { Sent } from "./sent";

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

/** What is said below the amount, as a key of the catalogue. Null: it settles exactly what is open. */
export function noteOf({
  open,
  amount,
  hasChanged,
  gets,
}: {
  open: Minor;
  /** Null: nothing usable is typed yet. */
  amount: Minor | null;
  /** Something else is open than when the page was opened. */
  hasChanged: boolean;
  /** The money comes to me. */
  gets: boolean;
}) {
  if (hasChanged) return { key: "changedOpen", amount: open } as const;
  if (open === 0) return { key: "nothingOpen", amount: 0 } as const;
  const left = amount === null ? 0 : open - amount;
  if (left === 0) return null;
  if (left > 0) return { key: "leftOpen", amount: left } as const;
  return { key: gets ? "tooMuchMe" : "tooMuch", amount: -left } as const;
}

/** What to ask about when somebody comes back from sending the money: what was entered, not all that is open. */
export function sentOf(
  { id }: Pick<Group, "id">,
  { payer, payee }: Pair,
  amount: Minor,
  method: PaymentMethod,
): Sent {
  return { group: id, payer, payee, amount, method };
}

/** Where I can pay this amount by PayPal. Null: not with this method, person or amount. */
export function paypalLinkOf(
  { me, currency }: Pick<Group, "me" | "currency">,
  { payer }: Pair,
  details: PaymentDetails | null,
  amount: Minor | null,
  method: PaymentMethod,
): string | null {
  return payer === me &&
    method === "paypal" &&
    details?.paypal &&
    amount !== null
    ? paypalUrl(details.paypal.handle, amount, currency)
    : null;
}

/** What the main button does. An open question comes first, or the same money would be sent twice. */
export function nextStep(
  isAsking: boolean,
  paypalLink: string | null,
): "ask" | "openPaypal" | "save" {
  if (isAsking) return "ask";
  return paypalLink ? "openPaypal" : "save";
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
