"use client";

import { type ReactNode, useId } from "react";

export function CheckRow({
  label,
  checked,
  onChange,
  hint,
  kind = "checkbox",
}: {
  label: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
  hint?: string;
  kind?: "checkbox" | "switch";
}) {
  const id = useId();
  const isSwitch = kind === "switch";
  return (
    <div
      className={`flex items-center gap-3 py-2 ${isSwitch ? "min-h-15 flex-row-reverse" : "min-h-12"}`}
    >
      <input
        id={id}
        type="checkbox"
        role={isSwitch ? "switch" : undefined}
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        aria-describedby={hint ? `${id}-hint` : undefined}
        className={isSwitch ? "switch" : "check"}
      />
      {/* The label fills the row, so the whole row is the target. */}
      <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer">
        {isSwitch ? <span className="font-medium">{label}</span> : label}
        {hint && (
          <span id={`${id}-hint`} className="block text-meta text-muted">
            {hint}
          </span>
        )}
      </label>
    </div>
  );
}
