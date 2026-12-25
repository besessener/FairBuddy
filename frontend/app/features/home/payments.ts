import { balancesOf } from "../../lib/balances";
import type { Entry, Group, Member, Minor } from "../../lib/client";
import { transfers } from "../../lib/domain/transfers";

/** Payments to me that I have not confirmed yet, oldest first. */
export function pendingPayments(
  group: Pick<Group, "me" | "members">,
  entries: readonly Entry[],
): { entry: Entry; payer: Member }[] {
  return entries
    .filter(
      (entry) =>
        entry.kind === "payment" &&
        entry.confirmed === false &&
        group.me in entry.shares,
    )
    .toReversed()
    .flatMap((entry) => {
      const payer = group.members.find(({ id }) => id in entry.payers);
      return payer ? [{ entry, payer }] : [];
    });
}

export interface NextPayment {
  group: Group;
  /** The other person. */
  person: Member;
  iPay: boolean;
  amount: Minor;
}

/** My suggested payments of all groups: first what I pay, then what I get, each in the order of the groups. */
export function nextPayments(groups: readonly Group[]): NextPayment[] {
  const found = groups.flatMap((group) =>
    transfers(balancesOf(group))
      .filter(({ from, to }) => from === group.me || to === group.me)
      .map(({ from, to, amount }) => {
        const iPay = from === group.me;
        const person = group.members.find(
          ({ id }) => id === (iPay ? to : from),
        )!;
        return { group, person, iPay, amount };
      }),
  );
  return [
    ...found.filter(({ iPay }) => iPay),
    ...found.filter(({ iPay }) => !iPay),
  ];
}
