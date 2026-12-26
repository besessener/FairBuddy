import type {
  DefaultSplit,
  Group,
  Member,
  MemberId,
  NewMember,
  PerMember,
} from "../client";
import { defaultColor } from "./limits";

// `version` rises here when settings or members change, as on the server.
// `revision`, `activityCount` and the like belong to the caller.

function openSpot({ id, name }: NewMember): Member {
  return {
    id,
    name,
    emoji: null,
    color: defaultColor(id),
    imageId: null,
    account: false,
    owner: false,
    archived: false,
    personId: null,
    balance: 0,
    used: false,
  };
}

function activeIds(members: Member[]): MemberId[] {
  return members
    .filter((member) => !member.archived)
    .map((member) => member.id);
}

/** Keeps the default split in step with the spots that new expenses can name. */
function fitSplit(
  split: DefaultSplit,
  before: MemberId[],
  after: MemberId[],
): DefaultSplit {
  const added = after.filter((id) => !before.includes(id));
  const gone = before.filter((id) => !after.includes(id));
  if (split.mode === "equal" || (added.length === 0 && gone.length === 0))
    return split;
  if (split.mode === "percent") return { mode: "equal" };
  const values = Object.fromEntries([
    ...Object.entries(split.values).filter(([id]) => !gone.includes(id)),
    ...added.map((id) => [id, 1] as const),
  ]);
  return Object.values(values).some((weight) => weight > 0)
    ? { mode: "shares", values }
    : { mode: "equal" };
}

function withMembers(group: Group, members: Member[]): Group {
  return {
    ...group,
    members,
    defaultSplit: fitSplit(
      group.defaultSplit,
      activeIds(group.members),
      activeIds(members),
    ),
    version: group.version + 1,
  };
}

/** A new open spot. The same id twice changes nothing. */
export function addMember(group: Group, member: NewMember): Group {
  if (group.members.some(({ id }) => id === member.id)) return group;
  return withMembers(group, [...group.members, openSpot(member)]);
}

/**
 * Takes the account off a spot, or removes an open one. What happens to the spot depends on what it is needed for:
 * never named in an entry: gone; settled: archived; open balance: it stays, so an open spot does not change at all.
 * `inRule`: a recurring expense names it, which needs the name as well.
 */
export function removeMember(
  group: Group,
  member: MemberId,
  inRule = false,
): Group {
  const spot = group.members.find(({ id }) => id === member);
  if (!spot) return group;
  const { balance, account, owner } = spot;
  const isNamed = spot.used || inRule;
  if (isNamed && !account && (balance !== 0 || spot.archived)) return group;
  const left: Member = {
    ...spot,
    imageId: null,
    account: false,
    owner: false,
    personId: null,
    archived: balance === 0,
  };
  const members = isNamed
    ? group.members.map((other) => (other === spot ? left : other))
    : group.members.filter((other) => other !== spot);
  const heir = owner ? members.find((other) => other.account) : undefined;
  return withMembers(
    group,
    members.map((other) =>
      other === heir ? { ...other, owner: true } : other,
    ),
  );
}

/** I take over an open spot; my present one, which no entry names, goes away. */
export function claimMember(group: Group, member: MemberId): Group {
  const mine = group.members.find(({ id }) => id === group.me);
  if (!mine || member === group.me) return group;
  const { emoji, color, imageId, account, owner, personId } = mine;
  const look = { emoji, color, imageId };
  const members = group.members
    .filter((other) => other !== mine)
    .map((other) =>
      other.id === member
        ? { ...other, ...look, account, owner, personId, archived: false }
        : other,
    );
  return { ...withMembers(group, members), me: member };
}

/** Everybody in `deltas`, zeros included, counts as named in an entry. Archived spots that owe or are owed reopen. */
export function applyDeltas(group: Group, deltas: PerMember): Group {
  const members = group.members.map((member) => {
    const delta = deltas[member.id];
    if (delta === undefined) return member;
    return {
      ...member,
      balance: member.balance + delta,
      used: true,
      archived: member.archived && delta === 0,
    };
  });
  const reopened = members.some(
    (member, index) => member.archived !== group.members[index]?.archived,
  );
  return reopened ? withMembers(group, members) : { ...group, members };
}
