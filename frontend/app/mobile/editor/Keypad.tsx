"use client";

import { useRef } from "react";

import { useFormat, useT } from "../../hooks/i18n";
import { padKeys } from "../../features/editor/amountText";
import { messages } from "../../features/editor/messages";
import type { CurrencyCode } from "../../lib/client";
import { haptic } from "../../lib/haptics";

const NAMES = {
  "÷": "dividedBy",
  "×": "times",
  "−": "minus",
  "+": "plus",
  "⌫": "deleteKey",
  ".": "decimal",
  ",": "decimal",
} as const;
const HOLD_MS = 400;

const LOOK =
  "pressable grid min-h-11 touch-manipulation place-items-center rounded-control font-display text-[1.375rem] font-bold select-none active:bg-accent-soft [@media(height>=46.25rem)]:min-h-12.5";

export function Keypad({
  currency,
  onKey,
  onClear,
}: {
  currency: CurrencyCode;
  onKey: (key: string) => void;
  onClear: () => void;
}) {
  const t = useT(messages);
  const { separator } = useFormat();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const isCleared = useRef(false);

  const hold = () => {
    isCleared.current = false;
    timer.current = setTimeout(() => {
      isCleared.current = true;
      haptic("tap");
      onClear();
    }, HOLD_MS);
  };
  const release = () => clearTimeout(timer.current);

  return (
    <div
      role="group"
      aria-label={t("numberPad")}
      className="mb-1.5 grid grid-cols-4 gap-1.5"
    >
      {padKeys(currency, separator).map((key) => {
        const name = key in NAMES ? t(NAMES[key as keyof typeof NAMES]) : null;
        const isDelete = key === "⌫";
        return (
          <button
            key={key}
            type="button"
            aria-label={name ?? undefined}
            // The caret stays where it is.
            onMouseDown={(event) => event.preventDefault()}
            onPointerDown={isDelete ? hold : undefined}
            onPointerUp={isDelete ? release : undefined}
            onPointerCancel={isDelete ? release : undefined}
            onPointerLeave={isDelete ? release : undefined}
            onContextMenu={(event) => event.preventDefault()}
            onClick={() => {
              if (isDelete && isCleared.current) isCleared.current = false;
              else onKey(key);
            }}
            className={`${LOOK} ${"÷×−+".includes(key) ? "bg-transparent" : "bg-card"}`}
          >
            {key}
          </button>
        );
      })}
    </div>
  );
}
