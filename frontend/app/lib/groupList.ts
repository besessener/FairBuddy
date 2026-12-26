import type { Group, GroupId } from "./client";

/** Pinned groups first, then the ones with the latest activity. */
export function sortGroups(groups: readonly Group[]): {
  active: Group[];
  archived: Group[];
} {
  const sorted = groups.toSorted(
    (a, b) =>
      Number(b.pinned) - Number(a.pinned) ||
      (a.lastActivityAt < b.lastActivityAt ? 1 : -1),
  );
  return {
    active: sorted.filter((group) => !group.archived),
    archived: sorted.filter((group) => group.archived),
  };
}

/** What others did in all groups since I last looked, except where I asked for quiet. */
export function newsOf(groups: Record<GroupId, Group>): number {
  return Object.values(groups)
    .filter(({ archived, muted }) => !archived && !muted)
    .reduce((sum, { unread }) => sum + unread, 0);
}

/** Where a new expense goes when no group is open: the last used group, else the first one. */
export function groupForNewEntry(
  groups: readonly Group[],
  last: GroupId | null,
): Group | null {
  const { active } = sortGroups(groups);
  return active.find((group) => group.id === last) ?? active[0] ?? null;
}

/** Only the owner can delete a group; everybody else can leave it. */
export function isOwner({ me, members }: Pick<Group, "me" | "members">) {
  return members.some(({ id, owner }) => owner && id === me);
}
