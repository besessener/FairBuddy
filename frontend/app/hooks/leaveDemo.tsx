"use client";

import { useEffect } from "react";

const DEMO_KEY = "fairbuddy.demo";

/** Whoever signs in or joins is done with the example. The app may be loaded already, so the page starts anew. */
export function useLeaveDemo(): void {
  useEffect(() => {
    try {
      if (!sessionStorage.getItem(DEMO_KEY)) return;
      sessionStorage.removeItem(DEMO_KEY);
    } catch {
      return;
    }
    location.reload();
  }, []);
}
