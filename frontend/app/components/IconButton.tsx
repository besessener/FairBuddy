"use client";

import type { ButtonHTMLAttributes, Ref } from "react";

import { Icon, type IconName } from "./Icon";

export function IconButton({
  icon,
  label,
  shortcut,
  className = "",
  ...rest
}: {
  icon: IconName;
  /** The accessible name, also shown as a tooltip. */
  label: string;
  shortcut?: string;
  ref?: Ref<HTMLButtonElement>;
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children">) {
  return (
    <button
      type="button"
      {...rest}
      aria-label={label}
      aria-keyshortcuts={shortcut}
      title={shortcut ? `${label} (${shortcut})` : label}
      className={`icon-button ${className}`}
    >
      <Icon name={icon} />
    </button>
  );
}
