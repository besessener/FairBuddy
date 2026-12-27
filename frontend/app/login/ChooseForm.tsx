"use client";

import { type FormEvent, useState } from "react";

import { FormAlert } from "../components/FormAlert";
import { Slab } from "../components/Slab";
import { useAuthCall } from "../hooks/authCall";
import { focusInvalid } from "../hooks/invalid";
import { usePrefs } from "../hooks/prefs";
import { useT } from "../hooks/translate";
import { isLongEnough } from "../lib/auth/check";
import type { Session } from "../lib/auth/session";
import { HiddenEmail } from "./HiddenEmail";
import { messages } from "./later/messages";
import { NewPasswordField } from "./NewPasswordField";
import { choosePassword } from "./startPassword";

/** The first sign-in with the password from our email: it opens nothing but this form. */
export function ChooseForm({
  session,
  email,
  start,
}: {
  session: Session;
  email: string;
  start: string;
}) {
  const t = useT(messages);
  const { stay } = usePrefs();
  const { call, isBusy, error, clear } = useAuthCall();
  const [password, setPassword] = useState("");
  const [wasSent, setWasSent] = useState(false);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setWasSent(true);
    if (!isLongEnough(password)) return focusInvalid(event.currentTarget);
    void call(() => choosePassword(session, email, start, password, stay));
  };
  return (
    <form noValidate onSubmit={submit} className="stack-5">
      <p>{t("chooseBody")}</p>
      <HiddenEmail email={email} />
      <NewPasswordField
        value={password}
        wasSent={wasSent}
        onChange={(value) => {
          setPassword(value);
          clear();
        }}
      />
      <FormAlert text={error} />
      <Slab type="submit" busy={isBusy}>
        {t("chooseNow")}
      </Slab>
    </form>
  );
}
