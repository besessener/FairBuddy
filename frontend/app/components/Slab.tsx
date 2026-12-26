"use client";

import type { ButtonHTMLAttributes, ComponentProps, Ref } from "react";

import { useT } from "../hooks/translate";
import { AppLink } from "./AppLink";
import { Icon, type IconName } from "./Icon";
import { messages } from "./messages";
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
  /** Ignores clicks and says so. The words keep their place, so the size stays. */
  busy?: boolean;
  ref?: Ref<HTMLButtonElement>;
} & ButtonHTMLAttributes<HTMLButtonElement>) {
  const t = useT(messages);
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
      <span className="grid min-w-0 flex-1 grid-cols-1 items-center *:[grid-area:1/1]">
        <span className={busy ? "invisible" : undefined}>{children}</span>
        {busy && <span>{t("busy")}</span>}
      </span>
      {busy ? (
        <Spinner />
      ) : (
        !rest["aria-disabled"] && <Icon name={icon} size={24} />
      )}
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
      <Icon name={icon} size={24} />
    </AppLink>
  );
}
