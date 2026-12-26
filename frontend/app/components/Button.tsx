"use client";

import type { ButtonHTMLAttributes, Ref } from "react";

import { Icon, type IconName } from "./Icon";
import { Spinner } from "./Spinner";

const LOOKS = { other: "", main: "word-main", danger: "word-danger" };

/** An underlined word, or a word with an icon. For the main action of a screen there is `Slab`. */
export function Button({
  variant = "other",
  icon,
  busy = false,
  shortcut,
  className = "",
  children,
  onClick,
  ...rest
}: {
  /** `main`: the first or the chosen one of several. */
  variant?: keyof typeof LOOKS;
  icon?: IconName;
  /** Shows that it is running and ignores clicks. */
  busy?: boolean;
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
      className={`word ${LOOKS[variant]} ${icon ? "word-icon" : ""} ${className}`}
    >
      {busy ? <Spinner /> : icon && <Icon name={icon} />}
      {children}
    </button>
  );
}
