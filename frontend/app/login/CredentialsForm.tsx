"use client";

import { type FormEvent, useState } from "react";

import { Button } from "../components/Button";
import { CheckRow } from "../components/CheckRow";
import { FormAlert } from "../components/FormAlert";
import { TextField } from "../components/TextField";
import { useAuthCall } from "../hooks/authCall";
import { useT } from "../hooks/translate";
import { focusInvalid } from "../hooks/invalid";
import { usePrefs } from "../hooks/prefs";
import { authCodeOf, isEmail, isLongEnough } from "../lib/auth/check";
import type { Session } from "../lib/auth/session";
import { setPrefs } from "../lib/prefs";
import { messages } from "./messages";

/** Email and password, to sign in or to sign up. */
export function CredentialsForm({
  session,
  mode,
  email,
  onEmail,
  onCode,
}: {
  session: Session;
  mode: "signin" | "signup";
  email: string;
  onEmail: (email: string) => void;
  /** A code is on its way. Being signed in needs no answer: the page follows the session. */
  onCode: () => void;
}) {
  const t = useT(messages);
  const { stay } = usePrefs();
  const { call, isBusy, error, clear } = useAuthCall();
  const [password, setPassword] = useState("");
  const [wasSent, setWasSent] = useState(false);
  const isNew = mode === "signup";
  const isEnough = isNew ? isLongEnough(password) : password !== "";
  const isMissing = wasSent && !isEnough;

  const enter = async () => {
    if (isNew) {
      const result = await session.signUp(email, password, stay);
      if (result === "confirm") onCode();
      return;
    }
    try {
      await session.signIn(email, password, stay);
    } catch (reason) {
      if (authCodeOf(reason) !== "unconfirmed") throw reason;
      onCode();
    }
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setWasSent(true);
    if (!isEmail(email) || !isEnough) return focusInvalid(event.currentTarget);
    void call(enter);
  };

  return (
    <form noValidate onSubmit={submit} className="space-y-5">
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
      <TextField
        // A manager must not fill the old password in where a new one is wanted.
        key={mode}
        label={t("password")}
        name="password"
        type="password"
        autoComplete={isNew ? "new-password" : "current-password"}
        value={password}
        hint={
          isNew && !isMissing
            ? t(isEnough ? "passwordGood" : "passwordHint")
            : undefined
        }
        error={
          isMissing ? t(isNew ? "passwordShort" : "passwordMissing") : undefined
        }
        onChange={(value) => {
          setPassword(value);
          clear();
        }}
      />
      <CheckRow
        label={t("stay")}
        hint={t("stayHint")}
        checked={stay}
        onChange={(value) => setPrefs({ stay: value })}
      />
      <FormAlert text={error} />
      <Button type="submit" variant="primary" full busy={isBusy}>
        {t(mode)}
      </Button>
    </form>
  );
}
