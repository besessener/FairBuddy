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
            className="flex min-h-15 w-full items-center gap-3 py-2 text-left hover:bg-wash"
          >
            <GroupMark group={group} />
            <span className="min-w-0 flex-1 font-medium">{group.name}</span>
            <Icon name="forward" />
          </button>
        </li>
      ))}
    </ul>
  );
}
