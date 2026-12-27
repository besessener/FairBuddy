"use client";

import { useEffect, useState } from "react";

import { IconButton } from "../components/IconButton";
import { EndDialog } from "../features/groupSettings/EndDialog";
import { messages } from "../features/home/messages";
import { useArchive } from "../features/home/useArchive";
import { useT } from "../hooks/i18n";
import { useOnlineOnly } from "../hooks/online";
import type { Group } from "../lib/client";
import { isOwner } from "../lib/groupList";
import { leavePanel } from "./focus";
import { SMALL_ICON } from "./looks";

/** What a finger does on a phone by pushing the row aside. */
export function GroupActions({ group }: { group: Group }) {
  const t = useT(messages);
  const archive = useArchive();
  const { blocked, guard } = useOnlineOnly();
  const [isEnding, setIsEnding] = useState(false);
  // The row takes the button along that had the focus.
  useEffect(() => () => leavePanel(null), []);
  const { name } = group;
  const isMine = isOwner(group);
  return (
    <>
      <IconButton
        icon={group.archived ? "undo" : "archive"}
        label={t(group.archived ? "unarchiveGroup" : "archiveGroup", { name })}
        aria-disabled={blocked}
        className={`${SMALL_ICON} text-plus`}
        onClick={() => archive(group)}
      />
      <IconButton
        icon={isMine ? "trash" : "leave"}
        label={t(isMine ? "deleteGroup" : "leaveGroup", { name })}
        aria-disabled={blocked}
        className={`${SMALL_ICON} text-error`}
        onClick={() => guard(() => setIsEnding(true))}
      />
      {isEnding && (
        <EndDialog
          group={group}
          end={isMine ? "delete" : "leave"}
          onClose={() => setIsEnding(false)}
        />
      )}
    </>
  );
}
