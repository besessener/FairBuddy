"use client";

import { type FormEvent, useId, useState } from "react";

import { Slab } from "../../components/Slab";
import { Dialog } from "../../components/Dialog";
import { FormAlert } from "../../components/FormAlert";
import { TextField } from "../../components/TextField";
import { useT } from "../../hooks/i18n";
import { focusInvalid } from "../../hooks/invalid";
import { isLongEnough } from "../../lib/auth/check";
import { authErrors } from "../../lib/auth/messages";
import type { Session } from "../../lib/auth/session";
import { showToast } from "../../lib/toast";
import { countPasskeys, type Others } from "../passkeys/count";
import { PasswordChanged } from "../passkeys/PasswordChanged";
import { messages } from "./account/messages";
import { useAuthCall } from "../../hooks/authCall";
import { CurrentPassword } from "./CurrentPassword";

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
  const e = useT(authErrors);
  const form = useId();
  const { call, isBusy, error } = useAuthCall();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [wasSent, setWasSent] = useState(false);

  /** Set once the password is changed, if they may still be in the account. */
  const [others, setOthers] = useState<Others | null>(null);

  const isShort = wasSent && !isLongEnough(next);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setWasSent(true);
    if (!current || !isLongEnough(next)) {
      return focusInvalid(event.currentTarget);
    }
    let found: Others = { count: 0, isAlone: true };
    const change = async () => {
      const isAlone = await session.changePassword(current, next);
      found = { count: await countPasskeys(session), isAlone };
    };
    if (!(await call(change))) return;
    if (found.count !== 0 || !found.isAlone) return setOthers(found);
    onClose();
    showToast({ text: t("passwordDone") });
  };

  if (others) {
    return (
      <PasswordChanged
        {...others}
        onShow={() => onPasskeys(next)}
        onClose={onClose}
      />
    );
  }
  return (
    <Dialog
      size="ask"
      title={t("passwordTitle")}
      onClose={onClose}
      footer={
        <Slab icon="check" type="submit" form={form} busy={isBusy}>
          {t("setPassword")}
        </Slab>
      }
    >
      <form id={form} noValidate onSubmit={submit} className="stack-5">
        <CurrentPassword
          email={email}
          value={current}
          onChange={setCurrent}
          wasSent={wasSent}
          isFirst
        />
        <TextField
          label={t("next")}
          name="new-password"
          type="password"
          autoComplete="new-password"
          value={next}
          hint={isShort ? undefined : t("nextHint")}
          error={isShort ? e("passwordWeak") : undefined}
          onChange={setNext}
        />
        <FormAlert text={error} />
      </form>
    </Dialog>
  );
}
