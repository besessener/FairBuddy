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
import { authErrors } from "../lib/auth/messages";
import { canUsePasskeys } from "../lib/auth/passkeyMemory";
import type { Session } from "../lib/auth/session";
import { setPrefs } from "../lib/prefs";
import { showToast } from "../lib/toast";
import { EmailField } from "./EmailField";
import { messages } from "./messages";
import { Outcome } from "./Outcome";
import { loadPasskeys, signInWithPasskey } from "./passkey";

/** Email and password, to sign in or to sign up. */
export function CredentialsForm({
  session,
  mode,
  email,
  startAt,
  invite,
  onEmail,
  onCode,
  onStart,
  onStartEnded,
  onRefused,
}: {
  session: Session;
  mode: "signin" | "signup";
  email: string;
  /** The field that takes the focus, when this form takes the place of another. */
  startAt?: "email" | "password";
  /** The code of the one that waits in this tab. */
  invite?: string;
  onEmail: (email: string) => void;
  /** A code is on its way. Being signed in needs no answer: the page follows the session. */
  onCode: () => void;
  /** This is the password from our email, and wants another one. */
  onStart: (password: string) => void;
  /** That password is too old. */
  onStartEnded: () => void;
  /** There is no account for this person at the moment. */
  onRefused: (reason: "inviteNeeded" | "accountsFull") => void;
}) {
  const t = useT(messages);
  const e = useT(authErrors);
  const { stay } = usePrefs();
  const { call, stop, isBusy, error, wasCancelled, clear } = useAuthCall();
  const [password, setPassword] = useState("");
  /** Which way in was tried last: with a passkey the password may be empty. */
  const [sent, setSent] = useState<"password" | "passkey" | null>(null);
  const isNew = mode === "signup";
  const isEnough = isNew ? isLongEnough(password) : password !== "";
  const isMissing = sent === "password" && !isEnough;
  // A passkey says whose it is, so nobody has to type that. What is there has to be right, though.
  const isBadEmail =
    sent !== null && !isEmail(email) && (sent === "password" || email !== "");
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
    try {
      if (isNew) {
        const result = await session.signUp(email, password, stay, invite);
        if (result === "confirm") onCode();
      } else await session.signIn(email, password, stay);
    } catch (reason) {
      const code = authCodeOf(reason);
      if (code === "unconfirmed") onCode();
      else if (code === "newPassword") onStart(password);
      else if (code === "inviteNeeded" || code === "accountsFull") {
        onRefused(code);
      } else {
        if (code === "startPassword") onStartEnded();
        throw reason;
      }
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
    if (email && !isEmail(email)) return focusInvalid(form.current!);
    void call((signal) =>
      signInWithPasskey(session, email, stay, signal, () =>
        showToast({ text: t("passkeyAgain") }),
      ),
    );
  };

  return (
    <form ref={form} noValidate onSubmit={submit} className="stack-5">
      <EmailField
        value={email}
        isBad={isBadEmail}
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
          isMissing
            ? isNew
              ? e("passwordWeak")
              : t("passwordMissing")
            : undefined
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
