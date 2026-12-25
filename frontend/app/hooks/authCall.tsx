"use client";

import { useRef, useState } from "react";

import { useT } from "./translate";
import { authCodeOf } from "../lib/auth/check";
import { authErrors } from "../lib/auth/messages";

/** One call to the sign-in service at a time, and the text when it was refused. */
export function useAuthCall() {
  const e = useT(authErrors);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isCalling = useRef(false);

  const call = async (work: () => Promise<unknown>): Promise<boolean> => {
    if (isCalling.current) return false;
    isCalling.current = true;
    setIsBusy(true);
    setError(null);
    try {
      await work();
      return true;
    } catch (reason) {
      setError(e(authCodeOf(reason)));
      return false;
    } finally {
      isCalling.current = false;
      setIsBusy(false);
    }
  };
  return { call, isBusy, error, clear: () => setError(null) };
}
