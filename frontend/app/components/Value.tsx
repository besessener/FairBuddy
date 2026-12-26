"use client";

import type { ButtonHTMLAttributes, ReactNode, Ref } from "react";

import { Icon } from "./Icon";

/** A value with a chevron: a tap offers others. Give it `aria-haspopup`, or a `popoverTarget`. */
export function Value({
  label,
  className = "",
  children,
  ...rest
}: {
  /** What is chosen here, small above the value. */
  label?: ReactNode;
  ref?: Ref<HTMLButtonElement>;
} & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...rest}
      className={`inline-flex min-h-11 min-w-0 items-center text-left ${className}`}
    >
      <span className="min-w-0">
        {label && <span className="block text-meta text-muted">{label} </span>}
        <span className="flex items-center gap-1.5">
          {children}
          <Icon name="down" size={16} />
        </span>
      </span>
    </button>
  );
}
