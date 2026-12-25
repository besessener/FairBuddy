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
        className={
          hideLabel ? "sr-only" : "mb-1.5 block text-small font-semibold"
        }
      >
        {label}
      </label>
      {children}
      {error && (
        <p
          id={`${id}-error`}
          className="mt-1.5 flex gap-1.5 text-small font-medium text-destructive"
        >
          <span className="pt-0.5">
            <Icon name="warning" size={16} />
          </span>
          {error}
        </p>
      )}
      {hint && (
        <p
          id={`${id}-hint`}
          className="mt-1.5 text-small text-muted-foreground"
        >
          {hint}
        </p>
      )}
    </div>
  );
}
