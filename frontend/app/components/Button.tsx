"use client";

import type { ButtonHTMLAttributes, Ref } from "react";

import { Icon, type IconName } from "./Icon";
import { Spinner } from "./Spinner";

const LOOKS = {
  primary: "button-primary",
  secondary: "",
  quiet: "button-quiet",
  destructive: "button-destructive",
};

export function Button({
  variant = "secondary",
  icon,
  busy = false,
  full = false,
  shortcut,
  className = "",
  children,
  onClick,
  ...rest
}: {
  variant?: keyof typeof LOOKS;
  icon?: IconName;
  /** Shows a spinner in place of the icon and ignores clicks. */
  busy?: boolean;
  full?: boolean;
  shortcut?: string;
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
      aria-keyshortcuts={shortcut}
      title={shortcut ? `(${shortcut})` : rest.title}
      className={`button ${LOOKS[variant]} ${full ? "w-full" : ""} ${className}`}
    >
      {busy ? <Spinner /> : icon && <Icon name={icon} />}
      {children}
    </button>
  );
}
