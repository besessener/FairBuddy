"use client";

import { useId } from "react";

import { useT } from "../hooks/i18n";
import type { Color } from "../lib/client";
import { colors } from "../lib/i18n/messages";
import { Icon } from "./Icon";
import { TILES } from "./tiles";

/** Round swatches; the check and not the color says which one is chosen. */
export function ColorChoice<C extends Color>({
  legend,
  value,
  options,
  onChange,
}: {
  legend: string;
  value: C;
  options: readonly C[];
  onChange: (color: C) => void;
}) {
  const t: (color: Color) => string = useT(colors);
  const name = useId();
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1.5 text-small font-semibold">{legend}</legend>
      <div
        className={
          options.length > 6
            ? "grid grid-cols-4 justify-items-center gap-3 sm:flex"
            : "flex flex-wrap gap-3"
        }
      >
        {options.map((option) => (
          <label
            key={option}
            title={t(option)}
            className={`keep-colors grid size-11 cursor-pointer place-items-center rounded-full text-on-accent ${TILES[option]} has-checked:outline-2 has-checked:outline-offset-2 has-checked:outline-foreground has-focus-visible:outline-3 has-focus-visible:outline-offset-4 has-focus-visible:outline-foreground`}
          >
            <input
              type="radio"
              name={name}
              value={option}
              checked={option === value}
              onChange={() => onChange(option)}
              className="sr-only"
            />
            <span className="sr-only">{t(option)}</span>
            {option === value && <Icon name="check" />}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
