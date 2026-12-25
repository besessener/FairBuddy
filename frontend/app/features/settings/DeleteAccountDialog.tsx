"use client";

import { useState } from "react";

import { Button } from "../../components/Button";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { useActions } from "../../hooks/data";
import { useT } from "../../hooks/i18n";
import { changeKnownEmail } from "../../lib/auth/passkeyMemory";
import { session } from "../../lib/auth/session";
import { messages } from "./account/messages";
import { messages as settings } from "./messages";
import { useBackup } from "./useBackup";

/** Afterwards the app signs out by itself and goes to the start. */
export function DeleteAccountDialog({ onClose }: { onClose: () => void }) {
  const t = useT(messages);
  const s = useT(settings);
  const { run } = useActions();
  const { save, isBusy: isSaving } = useBackup();
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");

  const erase = async () => {
    setState("busy");
    const user = session!.getState().user;
    try {
      await run((client) => client.deleteAccount());
      changeKnownEmail(user, null);
    } catch {
      setState("failed");
    }
  };
  return (
    <ConfirmDialog
      title={t("deleteTitle")}
      body={
        <div className="stack-3">
          <p>{t("deleteBody")}</p>
          <p>{t("deleteUnsettled")}</p>
          <Button icon="download" busy={isSaving} onClick={save}>
            {t("exportFirst")}
          </Button>
        </div>
      }
      acknowledge={s("understand")}
      confirm={t("deleteNow")}
      busy={state === "busy"}
      error={state === "failed" ? t("deleteFailed") : undefined}
      onConfirm={() => void erase()}
      onClose={onClose}
    />
  );
}
