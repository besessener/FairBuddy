"use client";

import { type FormEvent, useEffect, useRef, useState } from "react";

import { Slab } from "../components/Slab";
import { CodeField } from "../components/CodeField";
import { FormAlert } from "../components/FormAlert";
import { useAuthCall } from "../hooks/authCall";
import { useT } from "../hooks/translate";
import { focusInvalid } from "../hooks/invalid";
import { isLongEnough, isWholeCode } from "../lib/auth/check";
import type { Session } from "../lib/auth/session";
import { HiddenEmail } from "./HiddenEmail";
import { messages } from "./messages";
import { NewPasswordField } from "./NewPasswordField";

/** The code that was sent; with a new password when the old one is forgotten. */
export function CodeForm({
  session,
  step,
  email,
  onPasswordNeeded,
  onReset,
}: {
  session: Session;
  step: "confirm" | "reset";
  email: string;
  /** The address is confirmed, but nobody is signed in yet. */
  onPasswordNeeded: () => Promise<void>;
  /** The new password, before somebody is signed in with it, and null when that fails. */
  onReset: (password: string | null) => void;
}) {
  const t = useT(messages);
  const { call, isBusy, error, clear } = useAuthCall();
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [wasSent, setWasSent] = useState(false);
  const isReset = step === "reset";

  const field = useRef<HTMLInputElement>(null);
  useEffect(() => field.current?.focus(), []);

  const confirm = async (entered: string) => {
    const isRight = await call(async () => {
      const result = await session.confirm(email, entered);
      if (result === "password-needed") await onPasswordNeeded();
    });
    // The next one is typed over it.
    if (!isRight) field.current?.select();
  };
  const reset = async () => {
    onReset(password);
    if (!(await call(() => session.reset(email, code, password)))) {
      onReset(null);
    }
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setWasSent(true);
    if (!isWholeCode(code) || (isReset && !isLongEnough(password))) {
      return focusInvalid(event.currentTarget);
    }
    void (isReset ? reset() : confirm(code));
  };

  return (
    <form noValidate onSubmit={submit} className="stack-5">
      <HiddenEmail email={email} />
      <CodeField
        ref={field}
        value={code}
        onChange={(value) => {
          setCode(value);
          clear();
        }}
        onWhole={isReset ? undefined : (entered) => void confirm(entered)}
        onResend={() =>
          call(() => (isReset ? session.forgot(email) : session.resend(email)))
        }
        isInvalid={wasSent && !isWholeCode(code)}
      />
      {isReset && (
        <NewPasswordField
          value={password}
          wasSent={wasSent}
          onChange={(value) => {
            setPassword(value);
            clear();
          }}
        />
      )}
      <FormAlert
        text={
          error ?? (wasSent && !isWholeCode(code) ? t("codeMissing") : null)
        }
      />
      <Slab type="submit" busy={isBusy}>
        {t(isReset ? "resetNow" : "confirmNow")}
      </Slab>
    </form>
  );
}
