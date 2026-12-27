"use client";

import { useId } from "react";

import { describedBy, FieldFrame } from "./FieldFrame";
import { Icon } from "./Icon";

interface Option {
  value: string;
  label: string;
  group?: string;
}

export function SelectField({
  label,
  name,
  value,
  onChange,
  options,
  error,
  hint,
  hideLabel,
}: {
  label: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  options: Option[];
  error?: string;
  hint?: string;
  hideLabel?: boolean;
}) {
  const id = useId();
  const groups = Map.groupBy(options, (option) => option.group ?? "");
  const render = (list: Option[]) =>
    list.map((option) => (
      <option key={option.value} value={option.value}>
        {option.label}
      </option>
    ));

  return (
    <FieldFrame
      id={id}
      label={label}
      hideLabel={hideLabel}
      error={error}
      hint={hint}
    >
      <div className="relative">
        <select
          id={id}
          name={name}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(id, { error, hint })}
          className="field appearance-none truncate pr-10"
        >
          {[...groups].map(([group, list]) =>
            group ? (
              <optgroup key={group} label={group}>
                {render(list)}
              </optgroup>
            ) : (
              render(list)
            ),
          )}
        </select>
        <span className="pointer-events-none absolute inset-y-0 right-3 grid place-items-center">
          <Icon name="down" size={16} />
        </span>
      </div>
    </FieldFrame>
  );
}
