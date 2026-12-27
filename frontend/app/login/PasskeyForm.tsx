"use client";

import { useEffect } from "react";

import { Button } from "../components/Button";
import { CheckRow } from "../components/CheckRow";
import { Slab } from "../components/Slab";
import { useAuthCall } from "../hooks/authCall";
import { usePrefs } from "../hooks/prefs";
import { useT } from "../hooks/translate";
import { authCodeOf } from "../lib/auth/check";
import type { Session } from "../lib/auth/session";
import { setPrefs } from "../lib/prefs";
import { messages } from "./messages";
import { Outcome } from "./Outcome";
import { loadPasskeys, signInWithPasskey } from "./passkey";

/** For whoever has signed in here with a passkey before: one tap, and nothing to type. */
export function PasskeyForm({
  session,
  email,
  onGone,
  onPassword,
  onOther,
}: {
  session: Session;
  email: string;
  /** The account has no passkey any more. */
  onGone: () => void;
  onPassword: () => void;
  onOther: () => void;
}) {
  const t = useT(messages);
  const { stay } = usePrefs();
  const { call, isBusy, error, wasCancelled } = useAuthCall();
  // The browser asks only shortly after a tap, so the code is there before.
  useEffect(() => void loadPasskeys().catch(() => undefined), []);

  const enter = async (signal: AbortSignal) => {
    try {
      await signInWithPasskey(session, email, stay, signal);
    } catch (reason) {
      if (authCodeOf(reason) !== "noPasskey") throw reason;
      onGone();
    }
  };

  return (
    <div className="stack-5">
      <p className="font-medium wrap-anywhere">{email}</p>
      <CheckRow
        label={t("stay")}
        hint={t("stayHint")}
        checked={stay}
        onChange={(value) => setPrefs({ stay: value })}
      />
      <Outcome error={error} wasCancelled={wasCancelled} />
      <div>
        <Slab busy={isBusy} onClick={() => void call(enter)}>
          {t("withPasskey")}
        </Slab>
        <div className="mt-2 flex flex-wrap gap-x-6">
          <Button onClick={onPassword}>{t("withPassword")}</Button>
          <Button onClick={onOther}>{t("another")}</Button>
        </div>
      </div>
    </div>
  );
}
