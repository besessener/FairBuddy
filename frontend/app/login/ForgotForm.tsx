"use client";

import { type FormEvent, useState } from "react";

import { Button } from "../components/Button";
import { FormAlert } from "../components/FormAlert";
import { TextField } from "../components/TextField";
import { useAuthCall } from "../hooks/authCall";
import { useT } from "../hooks/translate";
import { focusInvalid } from "../hooks/invalid";
import { isEmail } from "../lib/auth/check";
import type { Session } from "../lib/auth/session";
import { messages } from "./messages";

export function ForgotForm({
  session,
  email,
  onEmail,
  onSent,
}: {
  session: Session;
  email: string;
  onEmail: (email: string) => void;
  onSent: (result: "reset" | "confirm") => void;
}) {
  const t = useT(messages);
  const { call, isBusy, error, clear } = useAuthCall();
  const [wasSent, setWasSent] = useState(false);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setWasSent(true);
    if (!isEmail(email)) return focusInvalid(event.currentTarget);
    void call(async () => onSent(await session.forgot(email)));
  };
  return (
    <form noValidate onSubmit={submit} className="space-y-5">
      <p className="text-body">{t("forgotBody")}</p>
      <TextField
        label={t("email")}
        name="email"
        type="email"
        inputMode="email"
        autoComplete="username"
        value={email}
        error={wasSent && !isEmail(email) ? t("emailBad") : undefined}
        onChange={(value) => {
          onEmail(value);
          clear();
        }}
      />
      <FormAlert text={error} />
      <Button type="submit" variant="primary" full busy={isBusy}>
        {t("sendCode")}
      </Button>
    </form>
  );
}
