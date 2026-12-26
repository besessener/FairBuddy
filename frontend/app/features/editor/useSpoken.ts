import { useEffect } from "react";

import { announce } from "../../lib/announce";

const SAY_AFTER_MS = 600;

/** Said once somebody has stopped typing. */
export function useSpoken(text: string): void {
  useEffect(() => {
    const timer = setTimeout(() => announce(text), SAY_AFTER_MS);
    return () => clearTimeout(timer);
  }, [text]);
}
