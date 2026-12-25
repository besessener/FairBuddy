"use client";

import {
  type FormEvent,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";

import { Button } from "../components/Button";
import { Slab } from "../components/Slab";
import { CheckRow } from "../components/CheckRow";
import { TextField } from "../components/TextField";
import { prepareOffer } from "../features/passkeys/offer";
import { useAuthCall } from "../hooks/authCall";
import { useT } from "../hooks/translate";
import { focusInvalid } from "../hooks/invalid";
import { usePrefs } from "../hooks/prefs";
import { authCodeOf, isEmail, isLongEnough } from "../lib/auth/check";
import { canUsePasskeys } from "../lib/auth/passkeyMemory";
import type { Session } from "../lib/auth/session";
import { setPrefs } from "../lib/prefs";
import { messages } from "./messages";
import { Outcome } from "./Outcome";
import { loadPasskeys, signInWithPasskey } from "./passkey";

/** Email and password, to sign in or to sign up. */
export function CredentialsForm({
  session,
  mode,
  email,
  startAt,
  onEmail,
  onCode,
}: {
  session: Session;
  mode: "signin" | "signup";
  email: string;
  /** The field that takes the focus, when this form takes the place of another. */
  startAt?: "email" | "password";
  onEmail: (email: string) => void;
  /** A code is on its way. Being signed in needs no answer: the page follows the session. */
  onCode: () => void;
}) {
  const t = useT(messages);
  const { stay } = usePrefs();
  const { call, stop, isBusy, error, wasCancelled, clear } = useAuthCall();
  const [password, setPassword] = useState("");
  /** Which way in was tried last: with a passkey the password may be empty. */
  const [sent, setSent] = useState<"password" | "passkey" | null>(null);
  const isNew = mode === "signup";
  const isEnough = isNew ? isLongEnough(password) : password !== "";
  const isMissing = sent === "password" && !isEnough;
  const isBadEmail = sent !== null && !isEmail(email);
  const hasPasskeys = !isNew && canUsePasskeys();

  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const field = startAt && form.current?.elements.namedItem(startAt);
    if (field instanceof HTMLElement) field.focus();
  }, [startAt]);
  // This form stays for both modes, but what was started in one must not end in the other.
  const leave = useEffectEvent(stop);
  useEffect(() => () => leave(), [mode]);
  useEffect(() => void prepareOffer(), []);
  // The browser asks only shortly after a tap, so the code is there before.
  useEffect(() => {
    if (hasPasskeys) loadPasskeys().catch(() => undefined);
  }, [hasPasskeys]);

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
    // Whoever types the password does not wait for the passkey any more.
    if (sent === "passkey") stop();
    setSent("password");
    if (!isEmail(email) || !isEnough) return focusInvalid(event.currentTarget);
    void call(enter);
  };

  const askPasskey = () => {
    if (isBusy) return;
    setSent("passkey");
    if (!isEmail(email)) return focusInvalid(form.current!);
    void call((signal) => signInWithPasskey(session, email, stay, signal));
  };

  return (
    <form ref={form} noValidate onSubmit={submit} className="stack-5">
      <TextField
        label={t("email")}
        name="email"
        type="email"
        inputMode="email"
        autoComplete="username"
        value={email}
        error={isBadEmail ? t("emailBad") : undefined}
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
      <Outcome error={error} wasCancelled={wasCancelled} />
      <div>
        <Slab type="submit" busy={isBusy && sent === "password"}>
          {t(mode)}
        </Slab>
        {hasPasskeys && (
          <Button
            busy={isBusy && sent === "passkey"}
            className="mt-2"
            onClick={askPasskey}
          >
            {t("withPasskey")}
          </Button>
        )}
      </div>
    </form>
  );
}
