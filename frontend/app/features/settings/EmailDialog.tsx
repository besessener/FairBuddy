"use client";

import { type FormEvent, useId, useState } from "react";

import { Slab } from "../../components/Slab";
import { CodeField } from "../../components/CodeField";
import { Dialog } from "../../components/Dialog";
import { FormAlert } from "../../components/FormAlert";
import { TextField } from "../../components/TextField";
import { useT } from "../../hooks/i18n";
import { focusInvalid } from "../../hooks/invalid";
import { isEmail, isWholeCode } from "../../lib/auth/check";
import { changeKnownEmail } from "../../lib/auth/passkeyMemory";
import type { Session } from "../../lib/auth/session";
import { showToast } from "../../lib/toast";
import { messages } from "./account/messages";
import { useAuthCall } from "../../hooks/authCall";
import { CurrentPassword } from "./CurrentPassword";

/** The new address counts once the code that was sent to it is entered. */
export function EmailDialog({
  session,
  email: old,
  onChanged,
  onClose,
}: {
  session: Session;
  /** The address of now. */
  email: string;
  onChanged: (email: string) => void;
  onClose: () => void;
}) {
  const t = useT(messages);
  const form = useId();
  const { call, isBusy, error, clear } = useAuthCall();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [wasSent, setWasSent] = useState(false);
  const [isSent, setIsSent] = useState(false);
  const [code, setCode] = useState("");
  const [isHasty, setIsHasty] = useState(false);
  const address = email.trim();
  const isBad = wasSent && !isEmail(address);

  const send = () => call(() => session.changeEmail(address));
  const confirm = async (entered: string) => {
    if (!(await call(() => session.confirmEmail(entered)))) return;
    changeKnownEmail(session.getState().user, address);
    onChanged(address);
    onClose();
    showToast({ text: t("emailDone", { email: address }) });
  };
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSent) {
      if (isWholeCode(code)) return confirm(code);
      setIsHasty(true);
      return focusInvalid(event.currentTarget);
    }
    setWasSent(true);
    if (!isEmail(address) || !password) {
      return focusInvalid(event.currentTarget);
    }
    // Whoever has the mailbox can set a new password, so the address is worth as much as that.
    const change = async () => {
      await session.renew(password);
      await session.changeEmail(address);
    };
    if (await call(change)) setIsSent(true);
  };

  return (
    <Dialog
      key={isSent ? "code" : "email"}
      size="ask"
      title={t("emailTitle")}
      onClose={onClose}
      onBack={
        isSent
          ? () => {
              setIsSent(false);
              setCode("");
              setIsHasty(false);
              clear();
            }
          : undefined
      }
      footer={
        <Slab
          icon={isSent ? "check" : "arrow"}
          type="submit"
          form={form}
          busy={isBusy}
        >
          {t(isSent ? "confirm" : "sendCode")}
        </Slab>
      }
    >
      <form id={form} noValidate onSubmit={submit} className="stack-5">
        {isSent ? (
          <>
            <p className="text-body wrap-anywhere">
              {t("codeSent", { email: address })}
            </p>
            <CodeField
              value={code}
              onChange={setCode}
              onWhole={(entered) => void confirm(entered)}
              onResend={send}
              isInvalid={error !== null}
              isMissing={isHasty && !isWholeCode(code)}
            />
          </>
        ) : (
          <>
            <TextField
              label={t("newEmail")}
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              value={email}
              hint={t("keepsOld")}
              error={isBad ? t("emailBad") : undefined}
              onChange={setEmail}
            />
            <CurrentPassword
              email={old}
              value={password}
              onChange={setPassword}
              wasSent={wasSent}
            />
          </>
        )}
        <FormAlert text={error} />
      </form>
    </Dialog>
  );
}
