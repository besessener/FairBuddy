import type { CurrencyCode, Group, MemberId, Minor, PerMember } from "./client";

export interface BalanceRow {
  member: Group["members"][number];
  side: "back" | "owe" | "none";
  /** Length of the bar, 0 to 100, relative to the largest balance. */
  percent: number;
}

/** I come first, then who gets most back. People who left show up only with an open balance. */
export function balanceRows(
  group: Pick<Group, "me" | "members">,
): BalanceRow[] {
  const members = group.members.filter(
    (member) => !member.archived || member.balance !== 0,
  );
  const largest = Math.max(
    1,
    ...members.map((member) => Math.abs(member.balance)),
  );
  return members
    .toSorted(
      (a, b) =>
        Number(b.id === group.me) - Number(a.id === group.me) ||
        b.balance - a.balance,
    )
    .map((member) => ({
      member,
      side: member.balance === 0 ? "none" : member.balance > 0 ? "back" : "owe",
      // Even a small balance is visible.
      percent:
        member.balance === 0
          ? 0
          : Math.max(3, (Math.abs(member.balance) / largest) * 100),
    }));
}

export interface Total {
  currency: CurrencyCode;
  back: Minor;
  owe: Minor;
}
export interface Headline {
  currency: CurrencyCode;
  word: "getBack" | "owe" | "even";
  /** Without a sign: the word says which way. */
  amount: Minor;
  /** Set when money goes both ways, so that the sum alone would hide something. */
  both: { back: Minor; owe: Minor } | null;
}

/** One line per currency, never added up. Settled currencies are left out. */
export function headlines(totals: readonly Total[]): Headline[] {
  return totals
    .filter(({ back, owe }) => back > 0 || owe > 0)
    .map(({ currency, back, owe }) => {
      const net = back - owe;
      return {
        currency,
        word: net === 0 ? "even" : net > 0 ? "getBack" : "owe",
        amount: Math.abs(net),
        both: back > 0 && owe > 0 ? { back, owe } : null,
      };
    });
}

/** The totals of `BalanceDisplay` for one group. */
export function totalsOf(group: Group): Total[] {
  const balance = balanceOf(group, group.me);
  return [
    {
      currency: group.currency,
      back: Math.max(balance, 0),
      owe: Math.max(-balance, 0),
    },
  ];
}

/** The totals of several groups, one line per currency. */
export function sumTotals(groups: readonly Group[]): Total[] {
  const sums = new Map<CurrencyCode, Total>();
  for (const { currency, back, owe } of groups.flatMap(totalsOf)) {
    const sum = sums.get(currency) ?? { currency, back: 0, owe: 0 };
    sums.set(currency, {
      currency,
      back: sum.back + back,
      owe: sum.owe + owe,
    });
  }
  return [...sums.values()];
}

export function balanceOf(
  group: Pick<Group, "members">,
  member: MemberId,
): Minor {
  return group.members.find(({ id }) => id === member)?.balance ?? 0;
}

/** What `transfers` takes, to find the fewest payments. */
export function balancesOf(group: Pick<Group, "members">): PerMember {
  return Object.fromEntries(
    group.members.map(({ id, balance }) => [id, balance]),
  );
}

/** Up to two letters: first and last word, whole characters. */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/);
  const letters = words.length > 1 ? [words[0], words.at(-1)] : [words[0]];
  return letters
    .map((word) => String.fromCodePoint(word!.codePointAt(0) ?? 0x2022))
    .join("")
    .toUpperCase();
}
