"use client";

import { useRouter } from "next/navigation";
import type { AnchorHTMLAttributes, MouseEvent, Ref } from "react";

import { useGo } from "../hooks/screen";
import {
  closeLayers,
  hasLayers,
  moveOverlay,
  openOverlay,
} from "../lib/navigate";
import { passToast } from "../lib/toast";
import { routeOf } from "../lib/urls";

function opensHere(event: MouseEvent<HTMLAnchorElement>): boolean {
  const { target } = event.currentTarget;
  return (
    !event.defaultPrevented &&
    event.button === 0 &&
    !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) &&
    (target === "" || target === "_self")
  );
}

/**
 * A link inside the app. `overlay` changes only the query of the page that is already open.
 * Not `next/link`: it would handle the same click a second time, and overlays never ask the server.
 */
export function AppLink({
  href,
  overlay,
  onClick,
  onPointerEnter,
  onFocus,
  ...rest
}: {
  /** From `lib/urls.ts`, with the base path. */
  href: string;
  overlay?: "push" | "replace";
  ref?: Ref<HTMLAnchorElement>;
} & AnchorHTMLAttributes<HTMLAnchorElement>) {
  const router = useRouter();
  const go = useGo();
  const prefetch = () => {
    if (!overlay) router.prefetch(routeOf(href));
  };

  return (
    <a
      {...rest}
      href={href}
      onPointerEnter={(event) => {
        onPointerEnter?.(event);
        prefetch();
      }}
      onFocus={(event) => {
        onFocus?.(event);
        prefetch();
      }}
      onTouchStart={prefetch}
      onClick={(event) => {
        onClick?.(event);
        if (!opensHere(event)) return;
        event.preventDefault();
        passToast();
        if (!overlay) return void go(href);
        const show = overlay === "push" ? openOverlay : moveOverlay;
        if (hasLayers()) void closeLayers().then(() => show(href));
        else show(href);
      }}
    />
  );
}
