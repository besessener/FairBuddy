"use client";

import { ActionRow } from "../../components/ActionRow";
import { GroupMark } from "../../components/GroupMark";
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
          <ActionRow
            mark={<GroupMark group={group} />}
            title={group.name}
            onClick={() => onPick(group)}
          />
        </li>
      ))}
    </ul>
  );
}
