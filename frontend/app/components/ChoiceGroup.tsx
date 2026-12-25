"use client";

import { type ReactNode, useId } from "react";

export function ChoiceGroup({
  legend,
  hideLegend = false,
  value,
  onChange,
  options,
  look = "chips",
}: {
  legend: ReactNode;
  hideLegend?: boolean;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: ReactNode; mark?: ReactNode }[];
  /** Segments have equal widths; for at most three options. */
  look?: "chips" | "segments";
}) {
  const name = useId();
  const chips = look === "chips";
  return (
    <fieldset className="min-w-0">
      <legend
        className={hideLegend ? "sr-only" : "mb-1.5 text-small font-semibold"}
      >
        {legend}
      </legend>
      <div
        className={
          chips
            ? "flex flex-wrap gap-2"
            : "grid auto-cols-fr grid-flow-col gap-1 rounded-control bg-muted p-1"
        }
      >
        {options.map((option) => (
          <label key={option.value} className={chips ? "chip" : "segment"}>
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={option.value === value}
              onChange={() => onChange(option.value)}
              className="sr-only"
            />
            {option.mark && <span aria-hidden="true">{option.mark}</span>}
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
