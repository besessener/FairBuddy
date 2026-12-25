"use client";

import type { KeyboardEvent, ReactNode } from "react";

/** Enter goes on to the next amount of the same list. */
function nextField(event: KeyboardEvent<HTMLInputElement>): void {
  if (event.key !== "Enter" || event.metaKey || event.ctrlKey) return;
  event.preventDefault();
  const list = event.currentTarget.closest("[data-parts]");
  const fields = [
    ...(list?.querySelectorAll<HTMLInputElement>("input[data-part]") ?? []),
  ];
  const next = fields[fields.indexOf(event.currentTarget) + 1];
  if (next) next.focus();
  else event.currentTarget.blur();
}

/** An amount or percentage at the end of a row. The placeholder says what an untouched row stands for. */
export function PartField({
  label,
  value,
  placeholder,
  unit,
  field,
  invalid = false,
  describedBy,
  onChange,
}: {
  label: string;
  value: string;
  placeholder: string;
  unit?: ReactNode;
  /** Set for the one that takes the focus when something is wrong. */
  field?: string;
  invalid?: boolean;
  describedBy?: string;
  onChange: (value: string) => void;
}) {
  return (
    <span className="relative block w-30 flex-none">
      <input
        data-part
        data-field={field}
        aria-label={label}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        value={value}
        placeholder={placeholder}
        inputMode="decimal"
        autoComplete="off"
        onFocus={(event) => event.target.select()}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={nextField}
        className={`field min-h-11 py-1.5 text-right tabular-nums ${unit ? "pr-8" : ""}`}
      />
      {unit && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-3 grid place-items-center text-small text-muted-foreground"
        >
          {unit}
        </span>
      )}
    </span>
  );
}
