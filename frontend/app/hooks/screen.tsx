"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useSyncExternalStore } from "react";

import { getLayout, type Layout, subscribeLayout } from "../lib/layouts";
import { closeLayers } from "../lib/navigate";
import { type GroupUrl, parseGroupUrl, routeOf } from "../lib/urls";

/** Undefined while prerendering and hydrating, then the tree to use. */
export function useLayout(): Layout | undefined {
  return useSyncExternalStore(subscribeLayout, getLayout, () => undefined);
}

export { useTitle } from "./title";

/** Editing and settling fill the screen of a phone: no tab bar, no lines above. */
export function isTask(url: GroupUrl | null): boolean {
  return Boolean(url && (url.new || url.edit || url.settle));
}

/** The open group, or null on every other page. The same object for the same address. Needs a Suspense boundary. */
export function useGroupUrl(): GroupUrl | null {
  const path = usePathname();
  const params = useSearchParams();
  return useMemo(
    () => (path === "/group/" ? parseGroupUrl(params) : null),
    [path, params],
  );
}

function focusHeading(heading: HTMLElement | null): void {
  heading?.focus({ preventScroll: true });
}

/** The ref for the heading (`tabIndex={-1}`) of an overlay that has just opened. */
export function useOverlayFocus(): (heading: HTMLElement | null) => void {
  return focusHeading;
}

let hasGone = false;

/** False while the page is the one that the browser has loaded. */
export function hasNavigated(): boolean {
  return hasGone;
}

/** Goes to a page by an address from `lib/urls.ts`; closes open dialogs first. */
export function useGo(): (
  url: string,
  options?: { replace?: boolean },
) => Promise<void> {
  const router = useRouter();
  return async (url, { replace = false } = {}) => {
    await closeLayers();
    hasGone = true;
    if (replace) router.replace(routeOf(url));
    else router.push(routeOf(url));
  };
}
