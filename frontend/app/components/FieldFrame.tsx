import type { ReactNode } from "react";

import { Icon } from "./Icon";

/** Label above, hint or error below. `describedBy` names the texts that exist. */
export function describedBy(
  id: string,
  { error, hint }: { error?: string; hint?: string },
): string | undefined {
  return (
    [error && `${id}-error`, hint && `${id}-hint`].filter(Boolean).join(" ") ||
    undefined
  );
}

/** What is wrong with a field, below it. */
export function FieldError({
  id,
  text,
  isAlert = false,
}: {
  id?: string;
  text: string;
  /** Read out at once. */
  isAlert?: boolean;
}) {
  return (
    <p
      id={id}
      role={isAlert ? "alert" : undefined}
      className="mt-1.5 flex gap-1.5 text-meta text-error"
    >
      <Icon name="warning" size={16} />
      {text}
    </p>
  );
}

export function FieldFrame({
  id,
  label,
  hideLabel = false,
  error,
  hint,
  children,
}: {
  id: string;
  label: string;
  hideLabel?: boolean;
  error?: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <label
        htmlFor={id}
        className={hideLabel ? "sr-only" : "mb-1.5 block text-meta font-medium"}
      >
        {label}
      </label>
      {children}
      {error && <FieldError id={`${id}-error`} text={error} />}
      {hint && (
        <p id={`${id}-hint`} className="mt-1.5 text-meta text-muted">
          {hint}
        </p>
      )}
    </div>
  );
}
