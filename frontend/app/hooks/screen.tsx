"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useSyncExternalStore } from "react";

import { getLayout, type Layout, subscribeLayout } from "../lib/layouts";
import { closeLayers } from "../lib/navigate";
import { type GroupUrl, parseGroupUrl, routeOf } from "../lib/urls";

/** Undefined while prerendering and hydrating, then the tree to use. */
export function useLayout(): Layout | undefined {
  return useSyncExternalStore(subscribeLayout, getLayout, () => undefined);
}

export { useTitle } from "./title";

/** The open group, or null on every other page. Needs a Suspense boundary. */
export function useGroupUrl(): GroupUrl | null {
  const path = usePathname();
  const params = useSearchParams();
  return path === "/group/" ? parseGroupUrl(params) : null;
}

function focusHeading(heading: HTMLElement | null): void {
  heading?.focus({ preventScroll: true });
}

/** The ref for the heading (`tabIndex={-1}`) of an overlay that has just opened. */
export function useOverlayFocus(): (heading: HTMLElement | null) => void {
  return focusHeading;
}

/** Goes to a page by an address from `lib/urls.ts`; closes open dialogs first. */
export function useGo(): (
  url: string,
  options?: { replace?: boolean },
) => Promise<void> {
  const router = useRouter();
  return async (url, { replace = false } = {}) => {
    await closeLayers();
    if (replace) router.replace(routeOf(url));
    else router.push(routeOf(url));
  };
}
