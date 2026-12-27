"use client";

import { type FormEvent, useId, useState } from "react";

import { Dialog } from "../../components/Dialog";
import { FormAlert } from "../../components/FormAlert";
import { Slab } from "../../components/Slab";
import { TextField } from "../../components/TextField";
import { useAuthCall } from "../../hooks/authCall";
import { focusInvalid } from "../../hooks/invalid";
import { useT } from "../../hooks/translate";
import { authErrors } from "../../lib/auth/messages";
import type { Session } from "../../lib/auth/session";
import { messages } from "./messages";

/** Before a new passkey, when the last sign-in was a while ago. */
export function PasswordAgain({
  session,
  onDone,
  onClose,
}: {
  session: Session;
  onDone: () => void;
  onClose: () => void;
}) {
  const t = useT(messages);
  const e = useT(authErrors);
  const form = useId();
  const { call, isBusy, error } = useAuthCall();
  const [password, setPassword] = useState("");
  const [wasSent, setWasSent] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setWasSent(true);
    if (!password) return focusInvalid(event.currentTarget);
    if (await call(() => session.renew(password))) onDone();
  };
  return (
    <Dialog
      size="ask"
      title={t("passwordAgain")}
      onClose={onClose}
      footer={
        <Slab icon="plus" type="submit" form={form} busy={isBusy}>
          {t("add")}
        </Slab>
      }
    >
      <form id={form} noValidate onSubmit={submit} className="stack-4">
        <p>{e("passwordNeeded")}</p>
        <TextField
          label={t("password")}
          name="current-password"
          type="password"
          autoComplete="current-password"
          value={password}
          error={wasSent && !password ? t("passwordMissing") : undefined}
          onChange={setPassword}
        />
        <FormAlert text={error} />
      </form>
    </Dialog>
  );
}
