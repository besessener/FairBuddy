"use client";

import { type FormEvent, useState } from "react";

import { Slab } from "../components/Slab";
import { FormAlert } from "../components/FormAlert";
import { useAuthCall } from "../hooks/authCall";
import { useT } from "../hooks/translate";
import { focusInvalid } from "../hooks/invalid";
import { authCodeOf, isEmail } from "../lib/auth/check";
import type { Session } from "../lib/auth/session";
import { EmailField } from "./EmailField";
import { messages } from "./later/messages";

export function ForgotForm({
  session,
  email,
  onEmail,
  onSent,
  onStartPassword,
}: {
  session: Session;
  email: string;
  onEmail: (email: string) => void;
  onSent: (result: "reset" | "confirm") => void;
  /** The one from our email was never used, so there is nothing to forget. */
  onStartPassword: () => void;
}) {
  const t = useT(messages);
  const { call, isBusy, error, clear } = useAuthCall();
  const [wasSent, setWasSent] = useState(false);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setWasSent(true);
    if (!isEmail(email)) return focusInvalid(event.currentTarget);
    void call(async () => {
      try {
        onSent(await session.forgot(email));
      } catch (reason) {
        if (authCodeOf(reason) === "startPassword") onStartPassword();
        throw reason;
      }
    });
  };
  return (
    <form noValidate onSubmit={submit} className="stack-5">
      <p>{t("forgotBody")}</p>
      <EmailField
        value={email}
        isBad={wasSent && !isEmail(email)}
        onChange={(value) => {
          onEmail(value);
          clear();
        }}
      />
      <FormAlert text={error} />
      <Slab type="submit" busy={isBusy}>
        {t("sendCode")}
      </Slab>
    </form>
  );
}
