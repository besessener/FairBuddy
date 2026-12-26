"use client";

import { type ReactNode, type RefObject, useId, useState } from "react";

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
  widest = "",
  onChange,
  ref: input,
  children,
}: {
  value: string;
  currency: CurrencyCode;
  error: string | null;
  note: string | null;
  /** The number is never larger than this text would be, so that all below stays where it is. */
  widest?: string;
  onChange: (value: string) => void;
  ref: RefObject<HTMLInputElement | null>;
  /** Amounts to choose from, beside the pencil. */
  children?: ReactNode;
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

  const size = fitNumber(before + shown + after, 6.25, 0.1);
  const below = error ? (
    <FieldError id={`${id}-note`} text={error} />
  ) : (
    <p id={`${id}-note`} className="min-h-4.5 text-meta text-muted">
      {note}
    </p>
  );

  return (
    <div>
      <label htmlFor={id} className="sr-only">
        {t("amount")}
      </label>
      <span className="@container block">
        <span
          className="inline-flex max-w-full items-baseline border-b-2 border-transparent pb-1.5 text-number whitespace-pre has-focus-visible:border-ink"
          style={{
            ...size,
            fontSize: `min(${size.fontSize}, ${fitNumber(widest, 6.25, 0.1).fontSize})`,
          }}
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
              className={`absolute inset-y-0 left-0 w-[calc(100%+0.06em)] bg-transparent p-0 outline-none placeholder:font-bold selection:bg-line selection:text-ink ${isGrouped ? "opacity-0" : ""}`}
            />
          </span>
          {after && <span aria-hidden="true">{after}</span>}
        </span>
      </span>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">{children || below}</div>
        <IconButton
          icon="edit"
          label={t("editAmount")}
          onClick={() => input.current?.focus()}
          className="-mr-[min(0.75rem,var(--m))]"
        />
      </div>
      {children && below}
    </div>
  );
}
