"use client";

import { useEffect, useState } from "react";

import { forgetInvite, keptInvite } from "../join/invite";
import type { Access } from "../lib/client";
import { loadAccess } from "./access";
import { signUpStep } from "./steps";

/** What there is for somebody who wants an account. It asks only when they do. */
export function useSignUp(isWanted: boolean) {
  const [invite, setInvite] = useState(keptInvite);
  /** The invite waits for the time after signing in: until then it is of no use. */
  const [isPassedOver, setIsPassedOver] = useState(false);
  const [access, setAccess] = useState<Access | null>(null);
  const found = signUpStep(isPassedOver ? undefined : invite, access);

  const isAsking = isWanted && !found;
  useEffect(() => {
    if (isAsking) void loadAccess().then(setAccess);
  }, [isAsking]);

  const askAgain = () => setAccess(null);
  return {
    /** Null until it is known. */
    found,
    invite,
    /** The most accounts there can be. */
    limit: access?.limit ?? 0,
    askAgain,
    /** Whoever has an account and lost its start password has to ask, invited or not. */
    passOver: () => setIsPassedOver(true),
    /** It is no longer valid. */
    dropInvite: () => {
      forgetInvite();
      setInvite(undefined);
      askAgain();
    },
  };
}
