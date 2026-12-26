"use client";

import { useState } from "react";

import { Dialog } from "../../components/Dialog";
import { useAppState } from "../../hooks/data";
import { useT } from "../../hooks/i18n";
import type { Group } from "../../lib/client";
import { sortGroups } from "../../lib/groupList";
import { AddPeopleDialog } from "../member/AddPeopleDialog";
import { NewGroupDialog } from "../newGroup/NewGroupDialog";
import { GroupChoice } from "./GroupChoice";
import { messages } from "./messages";

/** People live in groups: with one group there is nothing to choose, without any a new one starts. */
export function AddFriendDialog({ onClose }: { onClose: () => void }) {
  const t = useT(messages);
  const groups = useAppState((state) => state.groups);
  const [choice] = useState(() => sortGroups(Object.values(groups)).active);
  const [picked, setPicked] = useState<Group | null>(
    choice.length === 1 ? (choice[0] ?? null) : null,
  );

  if (choice.length === 0) return <NewGroupDialog onClose={onClose} />;
  if (picked) {
    return (
      <AddPeopleDialog group={groups[picked.id] ?? picked} onClose={onClose} />
    );
  }
  return (
    <Dialog title={t("pickGroup")} onClose={onClose}>
      <GroupChoice groups={choice} onPick={setPicked} />
    </Dialog>
  );
}
