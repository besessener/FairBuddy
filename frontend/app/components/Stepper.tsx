"use client";

import type { ReactNode } from "react";

import { useT } from "../hooks/translate";
import { defineMessages } from "../lib/i18n/core";
import { Glyph } from "./Glyph";

// The landing page uses this too, so it brings its own words and two icons, not all of them.
const PATHS = { less: "M5 12h14", more: "M12 5v14M5 12h14" };
const messages = defineMessages(
  { less: "Less", more: "More" },
  { less: "Weniger", more: "Mehr" },
);

export function Stepper({
  label,
  value,
  min = 0,
  max = 99,
  text = value,
  onChange,
}: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  /** Shown instead of the bare number, for example with a unit. */
  text?: ReactNode;
  onChange: (value: number) => void;
}) {
  const t = useT(messages);
  const button = (step: keyof typeof PATHS, next: number) => {
    const blocked = next < min || next > max;
    return (
      <button
        type="button"
        aria-label={t(step)}
        title={t(step)}
        aria-disabled={blocked || undefined}
        onClick={() => !blocked && onChange(next)}
        className="icon-button border-control-border bg-card"
      >
        <Glyph path={PATHS[step]} />
      </button>
    );
  };
  return (
    <div role="group" aria-label={label} className="inline-flex items-center">
      {button("less", value - 1)}
      <output className="min-w-10 px-1 text-center text-row tabular-nums">
        {text}
      </output>
      {button("more", value + 1)}
    </div>
  );
}
