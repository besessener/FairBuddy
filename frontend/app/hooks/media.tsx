"use client";

import { useSyncExternalStore } from "react";

export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (listener) => {
      const list = matchMedia(query);
      list.addEventListener("change", listener);
      return () => list.removeEventListener("change", listener);
    },
    () => matchMedia(query).matches,
    () => false,
  );
}

/** A finger, so a focused text field would bring up a keyboard over half of the screen. */
export function useIsTouch(): boolean {
  return useMedia("(pointer: coarse)");
}
