"use client";

import { type FormEvent, useId, useState } from "react";

import { Slab } from "../../components/Slab";
import { Dialog } from "../../components/Dialog";
import { FormAlert } from "../../components/FormAlert";
import { TextField } from "../../components/TextField";
import { useT } from "../../hooks/i18n";
import { focusInvalid } from "../../hooks/invalid";
import { isLongEnough } from "../../lib/auth/check";
import type { Session } from "../../lib/auth/session";
import { showToast } from "../../lib/toast";
import { countPasskeys } from "../passkeys/count";
import { PasswordChanged } from "../passkeys/PasswordChanged";
import { messages } from "./account/messages";
import { useAuthCall } from "../../hooks/authCall";

export function PasswordDialog({
  session,
  email,
  onPasskeys,
  onClose,
}: {
  session: Session;
  email: string;
  /** On to the list of passkeys. */
  onPasskeys: (password: string) => void;
  onClose: () => void;
}) {
  const t = useT(messages);
  const form = useId();
  const { call, isBusy, error } = useAuthCall();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [wasSent, setWasSent] = useState(false);

  /** Not 0 once the password is changed and passkeys still open the account. Null: nobody can tell. */
  const [passkeys, setPasskeys] = useState<number | null>(0);

  const isShort = wasSent && !isLongEnough(next);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setWasSent(true);
    if (!current || !isLongEnough(next)) {
      return focusInvalid(event.currentTarget);
    }
    let count: number | null = 0;
    const change = async () => {
      await session.changePassword(current, next);
      count = await countPasskeys(session);
    };
    if (!(await call(change))) return;
    if (count !== 0) return setPasskeys(count);
    onClose();
    showToast({ text: t("passwordDone") });
  };

  if (passkeys !== 0) {
    return (
      <PasswordChanged
        count={passkeys}
        onShow={() => onPasskeys(next)}
        onClose={onClose}
      />
    );
  }
  return (
    <Dialog
      title={t("passwordTitle")}
      onClose={onClose}
      footer={
        <Slab icon="check" type="submit" form={form} busy={isBusy}>
          {t("setPassword")}
        </Slab>
      }
    >
      <form id={form} noValidate onSubmit={submit} className="stack-5">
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
