"use client";

import { GroupMark } from "../../components/GroupMark";
import { Icon } from "../../components/Icon";
import type { Group } from "../../lib/client";

/** One tap picks a group. */
export function GroupChoice({
  groups,
  onPick,
}: {
  groups: Group[];
  onPick: (group: Group) => void;
}) {
  return (
    <ul className="divide-y">
      {groups.map((group) => (
        <li key={group.id}>
          <button
            type="button"
            onClick={() => onPick(group)}
            className="-mx-2 flex min-h-16 w-[calc(100%+1rem)] items-center gap-3 rounded-control px-2 py-2 text-left hover:bg-muted"
          >
            <GroupMark group={group} />
            <span className="min-w-0 flex-1 text-row">{group.name}</span>
            <Icon name="forward" />
          </button>
        </li>
      ))}
    </ul>
  );
}
