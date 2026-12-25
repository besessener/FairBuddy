import type {
  Group,
  GroupId,
  MemberId,
  Minor,
  NewMember,
} from "../../lib/client";
import { balancesOf, type Total } from "../../lib/balances";
import { transfers } from "../../lib/domain/transfers";
import { sortGroups } from "../../lib/groupList";
import { type Person, people } from "../../lib/people";
import { ulid } from "../../lib/ulid";

/** Named by any word of it, for the search. */
export function findPeople(all: Person[], query: string): Person[] {
  const wanted = query.trim().toLocaleLowerCase();
  return all.filter(({ name }) => name.toLocaleLowerCase().includes(wanted));
}

/** The person with this key, hidden or not. */
export function personOf(groups: Group[], key: string): Person | null {
  return people(groups, []).find((person) => person.key === key) ?? null;
}

/** For `BalanceDisplay`: what this person pays me counts as mine. */
export function totalsWith(person: Person): Total[] {
  return Object.entries(person.balances).map(([currency, amount]) => ({
    currency,
    back: Math.max(amount, 0),
    owe: Math.max(-amount, 0),
  }));
}

export interface SharedGroup {
  group: Group;
  memberId: MemberId;
  /** Above 0: this person pays me. */
  amount: Minor;
}

/** Every place of this person beside mine, with what is open between the two of us there. */
export function sharedGroups(groups: Group[], person: Person): SharedGroup[] {
  const { active, archived } = sortGroups(groups);
  return [...active, ...archived].flatMap((group) =>
    person.spots
      .filter(({ groupId }) => groupId === group.id)
      .map(({ memberId }) => ({
        group,
        memberId,
        amount: between(group, memberId),
      })),
  );
}

function between(group: Group, memberId: MemberId): Minor {
  const payment = transfers(balancesOf(group)).find(
    ({ from, to }) =>
      (from === memberId && to === group.me) ||
      (from === group.me && to === memberId),
  );
  if (!payment) return 0;
  return payment.to === group.me ? payment.amount : -payment.amount;
}

/** Groups in use where this person has no place yet. */
export function groupsWithout(groups: Group[], person: Person): Group[] {
  const taken = new Set<GroupId>(person.spots.map(({ groupId }) => groupId));
  return sortGroups(groups).active.filter(({ id }) => !taken.has(id));
}

/** Somebody with an account joins at once; a name alone gets an open spot. */
export function memberFrom(person: Person): NewMember {
  const [known] = person.spots;
  const member = { id: ulid(), name: person.name };
  return person.account && known ? { ...member, known } : member;
}
