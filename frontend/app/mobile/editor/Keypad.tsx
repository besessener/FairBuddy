"use client";

import { useRef } from "react";

import { Icon } from "../../components/Icon";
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
  "grid min-h-12 place-items-center leading-none select-none active:bg-wash focus-visible:-outline-offset-3 roomy:min-h-14";

export function Keypad({
  currency,
  onKey,
  onClear,
}: {
  currency: CurrencyCode;
  /** `isTapped`: with a finger or a mouse, not with a key or a switch. */
  onKey: (key: string, isTapped: boolean) => void;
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
    <div role="group" aria-label={t("numberPad")} className="grid grid-cols-4">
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
            onClick={({ detail }) => {
              if (isDelete && isCleared.current) isCleared.current = false;
              else onKey(key, detail > 0);
            }}
            className={`${LOOK} ${"÷×−+".includes(key) ? "text-[2.5rem]" : "text-[1.625rem] font-bold"}`}
          >
            {isDelete ? <Icon name="keypadDelete" size={24} /> : key}
          </button>
        );
      })}
    </div>
  );
}
