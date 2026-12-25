"use client";

import { useId } from "react";

import { useT } from "../hooks/i18n";
import type { Color } from "../lib/client";
import { colors } from "../lib/i18n/messages";
import { Icon } from "./Icon";
import { FACES } from "./tiles";

/** Squares of colour; the check and not the colour says which one is chosen. */
export function ColorChoice<C extends Color>({
  legend,
  value,
  options,
  onChange,
  nameOf,
}: {
  legend: string;
  value: C;
  options: readonly C[];
  onChange: (color: C) => void;
  /** Given: these are accents, which have colours and names of their own. */
  nameOf?: (color: C) => string;
}) {
  const t: (color: Color) => string = useT(colors);
  const name = useId();
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1.5 text-meta font-medium">{legend}</legend>
      <div
        className={`grid justify-start gap-2 ${options.length > 6 ? "grid-cols-[repeat(4,minmax(0,2.75rem))] sm:grid-cols-[repeat(8,2.75rem)]" : "grid-cols-[repeat(6,minmax(0,2.75rem))]"}`}
      >
        {options.map((option) => (
          <label
            key={option}
            title={(nameOf ?? t)(option)}
            data-accent={nameOf && option}
            className={`keep-colors focus-box grid aspect-square cursor-pointer place-items-center rounded text-on ${nameOf ? "bg-accent" : `bg-face ${FACES[option]}`}`}
          >
            <input
              type="radio"
              name={name}
              value={option}
              checked={option === value}
              onChange={() => onChange(option)}
              className="sr-only"
            />
            <span className="sr-only">{(nameOf ?? t)(option)}</span>
            {option === value && <Icon name="check" size={24} />}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
