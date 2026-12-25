"use client";

import { AddPeopleDialog } from "../../features/member/AddPeopleDialog";
import { InviteDialog } from "../../features/invite/InviteDialog";
import type { Group } from "../../lib/client";

export type Ask = "invite" | "people";

/** Gets the others in: with a link, or by name. */
export function AskDialog({
  asked,
  group,
  onClose,
}: {
  asked: Ask;
  group: Group;
  onClose: () => void;
}) {
  const Shown = asked === "invite" ? InviteDialog : AddPeopleDialog;
  return <Shown group={group} onClose={onClose} />;
}
