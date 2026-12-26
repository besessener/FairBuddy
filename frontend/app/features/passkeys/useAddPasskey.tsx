"use client";

import { useState } from "react";

import { useAuthCall } from "../../hooks/authCall";
import { useT } from "../../hooks/translate";
import { authCodeOf } from "../../lib/auth/check";
import { authErrors } from "../../lib/auth/messages";
import type { Passkeys } from "../../lib/auth/passkey";
import type { Session } from "../../lib/auth/session";
import { messages } from "./messages";
import { PasswordAgain } from "./PasswordAgain";

/** Adding a passkey to this device, with the dialog that may have to come first. */
export function useAddPasskey(
  session: Session,
  passkeys: Passkeys,
  /** This device has a passkey now. That it had one before is no error. */
  onAdded: (text: string) => void,
) {
  const t = useT(messages);
  const e = useT(authErrors);
  const { call, isBusy, error } = useAuthCall();
  const [isAsking, setIsAsking] = useState(false);

  const add = async (isSure = false) => {
    let said: string | null = null;
    await call(async (signal) => {
      try {
        await passkeys.add(signal, isSure);
        said = t("added");
      } catch (reason) {
        const code = authCodeOf(reason);
        if (code === "passwordNeeded") return setIsAsking(true);
        if (code !== "passkeyExists") throw reason;
        said = e(code);
      }
    });
    if (said) onAdded(said);
  };
  const question = isAsking && (
    <PasswordAgain
      session={session}
      onDone={() => {
        setIsAsking(false);
        void add(true);
      }}
      onClose={() => setIsAsking(false)}
    />
  );
  return { add: () => void add(), isBusy, error, question };
}
