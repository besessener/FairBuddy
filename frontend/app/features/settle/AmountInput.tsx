"use client";

import { type RefObject, useId, useState } from "react";

import { fitNumber } from "../../components/fit";
import { FieldError } from "../../components/FieldFrame";
import { IconButton } from "../../components/IconButton";
import { useFormat, useT } from "../../hooks/i18n";
import type { CurrencyCode } from "../../lib/client";
import { parseAmount } from "../../lib/forms/amount";
import { messages } from "./messages";
import { affixes } from "./settle";

/** The final total of the screen, which can be typed over: the input is as wide as its text. */
export function AmountInput({
  value,
  currency,
  error,
  note,
  onChange,
  ref: input,
}: {
  value: string;
  currency: CurrencyCode;
  error: string | null;
  note: string | null;
  onChange: (value: string) => void;
  ref: RefObject<HTMLInputElement | null>;
}) {
  const t = useT(messages);
  const format = useFormat();
  const id = useId();
  const { before, after } = affixes(format.money(0, currency));
  const placeholder = format.plain(0, currency);
  // Easy to read as "2,967.16", easy to change as "2967.16".
  const [isEditing, setIsEditing] = useState(false);
  const parsed = parseAmount(value, currency);
  const isGrouped = !isEditing && "minor" in parsed;
  const shown = isGrouped
    ? format
        .money(parsed.minor, currency)
        .slice(before.length, -after.length || undefined)
    : value || placeholder;

  return (
    <div>
      <label htmlFor={id} className="sr-only">
        {t("amount")}
      </label>
      <div className="flex items-end gap-2">
        <span className="@container min-w-0 flex-1">
          <span
            className="inline-flex max-w-full items-baseline border-b-2 border-edge pb-1.5 text-number whitespace-pre has-focus-visible:border-ink"
            style={fitNumber(before + shown + after, 6.25, 0.1)}
          >
            {before && <span aria-hidden="true">{before}</span>}
            <span className="relative min-w-[1ch]">
              {/* Gives the input the width of the text; `field-sizing` is not everywhere yet. */}
              <span aria-hidden="true" className={isGrouped ? "" : "invisible"}>
                {shown}
              </span>
              <input
                ref={input}
                id={id}
                name="amount"
                value={value}
                placeholder={placeholder}
                size={1}
                inputMode="decimal"
                autoComplete="off"
                enterKeyHint="done"
                aria-invalid={error ? true : undefined}
                aria-describedby={`${id}-note`}
                onChange={(event) => onChange(event.target.value)}
                onFocus={(event) => {
                  setIsEditing(true);
                  event.target.select();
                }}
                onBlur={() => setIsEditing(false)}
                className={`absolute inset-0 w-full bg-transparent p-0 outline-none ${isGrouped ? "opacity-0" : ""}`}
              />
            </span>
            {after && <span aria-hidden="true">{after}</span>}
          </span>
        </span>
        <IconButton
          icon="edit"
          label={t("editAmount")}
          onClick={() => input.current?.focus()}
          className="-mr-3"
        />
      </div>
      {error ? (
        <FieldError id={`${id}-note`} text={error} />
      ) : (
        <p id={`${id}-note`} className="mt-1.5 min-h-4.5 text-meta text-muted">
          {note}
        </p>
      )}
    </div>
  );
}
