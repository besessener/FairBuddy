"use client";

import { useEffect, useRef, useState } from "react";

import { useT } from "./translate";
import { authCodeOf } from "../lib/auth/check";
import { authErrors } from "../lib/auth/messages";

/**
 * One call to the sign-in service at a time, and the text when it was refused. The signal is aborted when the
 * component goes away or `stop` is called; nothing is shown about that call any more.
 */
export function useAuthCall() {
  const e = useT(authErrors);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wasCancelled, setWasCancelled] = useState(false);
  const running = useRef<AbortController>(null);

  useEffect(() => () => running.current?.abort(), []);

  const clear = () => {
    setError(null);
    setWasCancelled(false);
  };
  const stop = () => {
    running.current?.abort();
    running.current = null;
    setIsBusy(false);
  };
  const call = async (
    work: (signal: AbortSignal) => Promise<unknown>,
  ): Promise<boolean> => {
    if (running.current) return false;
    const mine = new AbortController();
    running.current = mine;
    setIsBusy(true);
    clear();
    try {
      await work(mine.signal);
      return true;
    } catch (reason) {
      const code = authCodeOf(reason);
      if (running.current !== mine) return false;
      if (code === "cancelled") setWasCancelled(true);
      else setError(e(code));
      return false;
    } finally {
      if (running.current === mine) {
        running.current = null;
        setIsBusy(false);
      }
    }
  };
  return { call, stop, isBusy, error, wasCancelled, clear };
}
