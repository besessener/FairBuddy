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

function onZoom(listener: () => void): () => void {
  visualViewport?.addEventListener("resize", listener);
  return () => visualViewport?.removeEventListener("resize", listener);
}

/** With two fingers, so that one finger has to be free to move the page in every direction. */
export function useIsZoomed(): boolean {
  return useSyncExternalStore(
    onZoom,
    () => (visualViewport?.scale ?? 1) > 1.01,
    () => false,
  );
}
