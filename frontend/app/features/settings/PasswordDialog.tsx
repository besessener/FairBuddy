"use client";

import { type FormEvent, useId, useState } from "react";

import { Button } from "../../components/Button";
import { Dialog } from "../../components/Dialog";
import { FormAlert } from "../../components/FormAlert";
import { TextField } from "../../components/TextField";
import { useT } from "../../hooks/i18n";
import { focusInvalid } from "../../hooks/invalid";
import { isLongEnough } from "../../lib/auth/check";
import type { Session } from "../../lib/auth/session";
import { showToast } from "../../lib/toast";
import { messages } from "./account/messages";
import { useAuthCall } from "../../hooks/authCall";

export function PasswordDialog({
  session,
  email,
  onClose,
}: {
  session: Session;
  email: string;
  onClose: () => void;
}) {
  const t = useT(messages);
  const form = useId();
  const { call, isBusy, error } = useAuthCall();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [wasSent, setWasSent] = useState(false);

  const isShort = wasSent && !isLongEnough(next);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setWasSent(true);
    if (!current || !isLongEnough(next)) {
      return focusInvalid(event.currentTarget);
    }
    if (!(await call(() => session.changePassword(current, next)))) return;
    onClose();
    showToast({ text: t("passwordDone") });
  };

  return (
    <Dialog
      title={t("passwordTitle")}
      onClose={onClose}
      footer={
        <Button type="submit" form={form} variant="primary" full busy={isBusy}>
          {t("setPassword")}
        </Button>
      }
    >
      <form id={form} noValidate onSubmit={submit} className="space-y-5">
        {/* Tells password managers whose password it is. */}
        <input
          type="text"
          name="username"
          autoComplete="username"
          value={email}
          readOnly
          hidden
        />
        <TextField
          data-focus-first=""
          label={t("current")}
          name="current-password"
          type="password"
          autoComplete="current-password"
          value={current}
          error={wasSent && !current ? t("currentMissing") : undefined}
          onChange={setCurrent}
        />
        <TextField
          label={t("next")}
          name="new-password"
          type="password"
          autoComplete="new-password"
          value={next}
          hint={isShort ? undefined : t("nextHint")}
          error={isShort ? t("nextShort") : undefined}
          onChange={setNext}
        />
        <FormAlert text={error} />
      </form>
    </Dialog>
  );
}
