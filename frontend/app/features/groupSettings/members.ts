import { balancesOf } from "../../lib/balances";
import type { Group, Member, MemberId, Transfer } from "../../lib/client";
import { transfers } from "../../lib/domain/transfers";

/** Me first, the others in the order they joined. */
export function sortMembers(group: Pick<Group, "me" | "members">): {
  here: Member[];
  left: Member[];
} {
  const isMe = (member: Member) => (member.id === group.me ? 0 : 1);
  return {
    here: group.members
      .filter((member) => !member.archived)
      .sort((a, b) => isMe(a) - isMe(b)),
    left: group.members.filter((member) => member.archived),
  };
}

export type MemberAction = "rename" | "invite" | "claim" | "remove";

/** What I may do with somebody. Leaving is not among it: that has its own button. */
export function actionsFor(
  group: Pick<Group, "me" | "members">,
  member: Member,
): MemberAction[] {
  if (member.id === group.me) return ["rename"];
  const me = group.members.find(({ id }) => id === group.me);
  if (member.account) return me?.owner ? ["remove"] : [];
  // Taking over another spot gives mine up, so nothing may depend on mine.
  return me?.used
    ? ["rename", "invite", "remove"]
    : ["rename", "invite", "claim", "remove"];
}

/**
 * - "settle": an open spot that still owes or is owed; nobody would be left to pay.
 * - "ask": somebody loses access, or a used spot goes for good.
 * - "undo": the spot can be added again as it was.
 */
export function removalOf(
  member: Pick<Member, "account" | "balance" | "used">,
): "settle" | "ask" | "undo" {
  if (member.account) return "ask";
  if (member.balance !== 0) return "settle";
  return member.used ? "ask" : "undo";
}

/** The suggested payment that would settle the most for somebody. */
export function paymentOf(
  group: Group,
  member: MemberId,
): Transfer | undefined {
  return transfers(balancesOf(group))
    .filter(({ from, to }) => from === member || to === member)
    .sort((a, b) => b.amount - a.amount)[0];
}

/** Nobody else with an account: when I leave, the group goes. */
export function isLastAccount(group: Pick<Group, "me" | "members">): boolean {
  return !group.members.some(({ id, account }) => account && id !== group.me);
}
