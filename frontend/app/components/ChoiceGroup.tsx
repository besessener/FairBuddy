"use client";

import { type ReactNode, useEffect, useId, useRef } from "react";

const LOOKS = {
  tabs: ["tabs", "tab"],
  // The target is wider than a short word, but does not move the next one away.
  words: [
    "flex flex-wrap gap-x-6",
    "word relative min-w-0 cursor-pointer before:absolute before:inset-y-0 before:-inset-x-3",
  ],
};

/**
 * One of several. `tabs`: headings in a row, for views that take each other's place. `words`: the chosen one has the
 * thick line, for settings.
 */
export function ChoiceGroup({
  legend,
  hideLegend = false,
  value,
  onChange,
  options,
  look = "tabs",
  className = "",
}: {
  legend: ReactNode;
  hideLegend?: boolean;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: ReactNode; mark?: ReactNode }[];
  look?: keyof typeof LOOKS;
  /** Of the row. `run-off` lets tabs reach the edges of the page. */
  className?: string;
}) {
  const name = useId();
  const row = useRef<HTMLDivElement>(null);
  const [list, item] = LOOKS[look];
  const isWords = look === "words";
  // Never the page: only the row moves, so that the chosen one can be seen.
  useEffect(() => {
    const box = row.current!;
    const chosen = box.querySelector("input:checked")?.parentElement;
    if (chosen && box.scrollWidth > box.clientWidth)
      box.scrollLeft =
        chosen.offsetLeft - (box.clientWidth - chosen.offsetWidth) / 2;
  }, [value]);

  return (
    // While the text of a field is selected, browsers ignore the first tap on a label that can be selected, too.
    <fieldset className="min-w-0 select-none">
      <legend className={hideLegend ? "sr-only" : "text-meta font-medium"}>
        {legend}
      </legend>
      <div
        ref={row}
        className={`relative ${list} ${options.length > 3 ? "tabs-small" : ""} ${className}`}
      >
        {options.map((option) => (
          <label
            key={option.value}
            className={`${item} ${isWords ? "focus-box" : ""} ${isWords && option.value === value ? "word-main" : ""}`}
          >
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
