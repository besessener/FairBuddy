"use client";

import { useState } from "react";

import { Button } from "../../components/Button";
import { Dialog } from "../../components/Dialog";
import { Icon } from "../../components/Icon";
import { useActions } from "../../hooks/data";
import { useT } from "../../hooks/i18n";
import type { Group, Member } from "../../lib/client";
import { ApiError } from "../../lib/data/retry";
import { haptic } from "../../lib/haptics";
import { errorKey, errors } from "../../lib/i18n/errors";
import { common } from "../../lib/i18n/messages";
import { showToast } from "../../lib/toast";
import { messages } from "./messages";

/** I joined as somebody new, but I was in the group already. */
export function ClaimDialog({
  group,
  member,
  onClose,
}: {
  group: Group;
  member: Member;
  onClose: () => void;
}) {
  const t = useT(messages);
  const c = useT(common);
  const e = useT(errors);
  const { run } = useActions();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const claim = async () => {
    setBusy(true);
    try {
      await run((client) => client.claimMember(group.id, member.id), group.id);
      haptic("saved");
      showToast({ text: t("claimed", { name: member.name }) });
      onClose();
    } catch (reason) {
      const code = reason instanceof ApiError ? reason.code : "internal";
      setError(code === "spot_in_use" ? t("claimUsed") : e(errorKey(code)));
      setBusy(false);
    }
  };

  return (
    <Dialog
      title={t("claimTitle", { name: member.name })}
      onClose={onClose}
      footer={
        <div className="grid grid-cols-2 gap-3">
          <Button onClick={onClose}>{c("cancel")}</Button>
          <Button variant="primary" busy={busy} onClick={claim}>
            {t("claim")}
          </Button>
        </div>
      }
    >
      <p className="text-body">{t("claimBody")}</p>
      {error && (
        <p role="alert" className="mt-3 flex gap-2 text-body text-destructive">
          <span className="pt-0.5">
            <Icon name="warning" />
          </span>
          {error}
        </p>
      )}
    </Dialog>
  );
}
