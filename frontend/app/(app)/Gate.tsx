"use client";

import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useRef, useSyncExternalStore } from "react";

import { useMode } from "../hooks/data";
import { session } from "../lib/auth/session";
import { closeLayers } from "../lib/navigate";
import { landingUrl, loginUrl, routeOf } from "../lib/urls";

const never = () => () => {};
/** Whether somebody is signed in takes a moment to find out. */
const isKnown = () => session?.getState().status !== "loading";

/**
 * Without an account, a trial or the demo there is nothing to show here. Whoever left on purpose goes to the start,
 * everybody else signs in and comes back.
 */
export function Gate({ children }: { children: ReactNode }) {
  const router = useRouter();
  const mode = useMode();
  const known = useSyncExternalStore(
    session?.subscribe ?? never,
    isKnown,
    () => false,
  );
  const outside = known && mode === "none";

  const wasInside = useRef(false);

  useEffect(() => {
    if (mode !== "none") wasInside.current = true;
    if (!outside) return;
    const hasLeft = wasInside.current && !session?.getState().ended;
    const here = location.pathname + location.search;
    const target =
      session && !hasLeft ? loginUrl("signin", here) : landingUrl();
    // The dialog that ended it still leaves its history entry, which would call this navigation off.
    void closeLayers().then(() => router.replace(routeOf(target)));
  }, [mode, outside, router]);

  return outside ? null : children;
}
