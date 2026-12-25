"use client";

import { useEffect, useEffectEvent, useState } from "react";

import { countPasskeys } from "../features/passkeys/count";
import { PasskeysDialog } from "../features/passkeys/PasskeysDialog";
import { PasswordChanged } from "../features/passkeys/PasswordChanged";
import type { Session } from "../lib/auth/session";
import { LoginSkeleton } from "./LoginSkeleton";

/** Signed in with a new password: a word about the passkeys that still open the account, if there are any. */
export function AfterReset({
  session,
  password,
  onDone,
}: {
  session: Session;
  /** The new one. */
  password: string;
  onDone: () => void;
}) {
  const [count, setCount] = useState<number | null>(0);
  const [isListed, setIsListed] = useState(false);
  const tell = useEffectEvent((found: number | null) => {
    if (found === 0) onDone();
    else setCount(found);
  });
  useEffect(() => {
    void countPasskeys(session).then((found) => tell(found));
  }, [session]);

  return (
    <>
      <LoginSkeleton />
      {count !== 0 &&
        (isListed ? (
          <PasskeysDialog
            session={session}
            password={password}
            onClose={onDone}
          />
        ) : (
          <PasswordChanged
            count={count}
            onShow={() => setIsListed(true)}
            onClose={onDone}
          />
        ))}
    </>
  );
}
