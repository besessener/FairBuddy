"use client";

import type { ButtonHTMLAttributes, ComponentProps, Ref } from "react";

import { AppLink } from "./AppLink";
import { Icon, type IconName } from "./Icon";
import { Spinner } from "./Spinner";

/**
 * The main action, at most one on a screen: an area of the accent that touches the edges. At the foot of a dialog or
 * a panel it is a bar. While `aria-disabled`, its words say what is missing.
 */
export function Slab({
  icon = "arrow",
  busy = false,
  className = "",
  children,
  onClick,
  ...rest
}: {
  icon?: IconName;
  /** Ignores clicks. The size stays, so the words may change. */
  busy?: boolean;
  ref?: Ref<HTMLButtonElement>;
} & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...rest}
      onClick={(event) => {
        if (busy) event.preventDefault();
        else onClick?.(event);
      }}
      aria-busy={busy || undefined}
      className={`slab ${className}`}
    >
      <span className="min-w-0 flex-1">{children}</span>
      {busy ? <Spinner /> : !rest["aria-disabled"] && <Icon name={icon} />}
    </button>
  );
}

export function SlabLink({
  icon = "arrow",
  className = "",
  children,
  ...rest
}: { icon?: IconName } & ComponentProps<typeof AppLink>) {
  return (
    <AppLink {...rest} className={`slab ${className}`}>
      <span className="min-w-0">{children}</span>
      <Icon name={icon} />
    </AppLink>
  );
}
