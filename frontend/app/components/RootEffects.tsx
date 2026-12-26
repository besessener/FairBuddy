"use client";

import { useEffect, useLayoutEffect } from "react";

import { applyPrefs, watchPrefs } from "../lib/prefs";
import { startUpdates } from "../lib/update";

/** What every page needs once it is alive. The script in the head did the first part already. */
export function RootEffects() {
  useLayoutEffect(() => {
    applyPrefs();
    return watchPrefs();
  }, []);
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    // Without the worker the app only cannot start offline.
    startUpdates().catch(() => {});
  }, []);
  return null;
}

// Both error screens take it from here, or each page would get it twice.
export { Crash } from "./Crash";
