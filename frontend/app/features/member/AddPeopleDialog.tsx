"use client";

import dynamic from "next/dynamic";
import { useState } from "react";

import { Button } from "../../components/Button";
import { Dialog } from "../../components/Dialog";
import { useActions } from "../../hooks/data";
import { useFormat, useT } from "../../hooks/i18n";
import { useOnlineOnly } from "../../hooks/online";
import type { Group } from "../../lib/client";
import { haptic } from "../../lib/haptics";
import { showToast } from "../../lib/toast";
import { messages } from "./messages";
import { toMembers } from "./people";
import { usePeople } from "./PeopleField";

const InviteDialog = dynamic(
  () => import("../invite/InviteDialog").then((module) => module.InviteDialog),
  { ssr: false },
);

export function AddPeopleDialog({
  group,
  onClose,
}: {
  group: Group;
  onClose: () => void;
}) {
  const t = useT(messages);
  const format = useFormat();
  const { addMember } = useActions();
  const { blocked, guard } = useOnlineOnly();
  const [inviting, setInviting] = useState(false);
  function submit() {
    const all = take();
    if (!all) return;
    if (all.length === 0) {
      showToast({ text: t("nobody") });
      return;
    }
    toMembers(all).forEach((member) => addMember(group.id, member));
    haptic("saved");
    showToast({
      text: t("saved", { names: format.list(all.map(({ name }) => name)) }),
    });
    onClose();
  }

  const { choices, take, field } = usePeople({
    group,
    present: group.members
      .filter((member) => !member.archived)
      .map(({ name }) => name),
    onDone: () => guard(submit),
  });
  if (inviting) return <InviteDialog group={group} onClose={onClose} />;

  return (
    <Dialog
      title={t("title")}
      onClose={onClose}
      footer={
        <Button
          variant="primary"
          full
          aria-disabled={blocked}
          onClick={() => guard(submit)}
        >
          {choices.length > 0
            ? t("submit", { count: choices.length })
            : t("submitNone")}
        </Button>
      }
    >
      {field}
      <Button
        variant="quiet"
        icon="qr"
        className="mt-4 -ml-3"
        onClick={() => setInviting(true)}
      >
        {t("invite")}
      </Button>
    </Dialog>
  );
}
