"use client";

import { useRef, useState } from "react";

import { Button } from "../../components/Button";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { useAuthCall } from "../../hooks/authCall";
import { useActions } from "../../hooks/data";
import { useT } from "../../hooks/i18n";
import { focusInvalid } from "../../hooks/invalid";
import { changeKnownEmail } from "../../lib/auth/passkeyMemory";
import type { Session } from "../../lib/auth/session";
import { messages } from "./account/messages";
import { CurrentPassword } from "./CurrentPassword";
import { messages as settings } from "./messages";
import { useBackup } from "./useBackup";

/** Afterwards the app signs out by itself and goes to the start. */
export function DeleteAccountDialog({
  session,
  email,
  onClose,
}: {
  session: Session;
  email: string;
  onClose: () => void;
}) {
  const t = useT(messages);
  const s = useT(settings);
  const { run } = useActions();
  const { save, isBusy: isSaving } = useBackup();
  const { call, isBusy, error } = useAuthCall();
  const form = useRef<HTMLFormElement>(null);
  const [password, setPassword] = useState("");
  const [wasSent, setWasSent] = useState(false);
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");

  const erase = async () => {
    setWasSent(true);
    setState("idle");
    if (!password) return focusInvalid(form.current!);
    if (!(await call(() => session.renew(password)))) return;
    setState("busy");
    const user = session.getState().user;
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
          {/* Enter does nothing: the tick comes first. */}
          <form
            ref={form}
            noValidate
            onSubmit={(event) => event.preventDefault()}
          >
            <CurrentPassword
              email={email}
              value={password}
              onChange={setPassword}
              wasSent={wasSent}
            />
          </form>
        </div>
      }
      acknowledge={s("understand")}
      confirm={t("deleteNow")}
      busy={isBusy || state === "busy"}
      error={error ?? (state === "failed" ? t("deleteFailed") : undefined)}
      onConfirm={() => void erase()}
      onClose={onClose}
    />
  );
}
