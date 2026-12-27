"use client";

import { useEffect, useEffectEvent, useState } from "react";

import type { Others } from "../features/passkeys/count";
import { PasskeysDialog } from "../features/passkeys/PasskeysDialog";
import { PasswordChanged } from "../features/passkeys/PasswordChanged";
import type { Session } from "../lib/auth/session";
import { LoginSkeleton } from "./LoginSkeleton";
import { othersAfter, type Reset } from "./others";

/** Signed in with a new password: a word about whoever may still be in the account, if there is anybody. */
export function AfterReset({
  session,
  reset,
  onDone,
}: {
  session: Session;
  reset: Reset;
  onDone: () => void;
}) {
  const [others, setOthers] = useState<Others | null>(null);
  const [isListed, setIsListed] = useState(false);
  const tell = useEffectEvent((found: Others) => {
    if (found.count === 0 && found.isAlone) onDone();
    else setOthers(found);
  });
  useEffect(() => {
    void othersAfter(session, reset).then((found) => tell(found));
  }, [session, reset]);

  return (
    <>
      <LoginSkeleton />
      {others &&
        (isListed ? (
          <PasskeysDialog
            session={session}
            password={reset.password}
            onClose={onDone}
          />
        ) : (
          <PasswordChanged
            {...others}
            onShow={() => setIsListed(true)}
            onClose={onDone}
          />
        ))}
    </>
  );
}
