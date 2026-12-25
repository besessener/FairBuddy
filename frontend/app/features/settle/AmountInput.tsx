"use client";

import { type RefObject, useId, useState } from "react";

import { Icon } from "../../components/Icon";
import { IconButton } from "../../components/IconButton";
import { useFormat, useT } from "../../hooks/i18n";
import type { CurrencyCode } from "../../lib/client";
import { parseAmount } from "../../lib/forms/amount";
import { messages } from "./messages";
import { affixes, amountSize } from "./settle";

/** The second value is the widest text of that size in em; it shrinks on narrow screens and with large type. */
const SIZES = {
  large: { look: "text-amount-xl", fontSize: fit("3.5rem", 4.2) },
  medium: { look: "text-amount-lg", fontSize: fit("2.75rem", 6) },
  small: { look: "text-title-lg", fontSize: fit("1.75rem", 9) },
};

function fit(size: string, ems: number): string {
  // What is left between the padding of the page, the button and its counterpart.
  return `min(${size}, (100vw - 7.75rem) / ${ems})`;
}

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
  const { look, fontSize } = SIZES[amountSize(before + shown + after)];

  return (
    <div>
      <label htmlFor={id} className="sr-only">
        {t("amount")}
      </label>
      {/* As wide as the button on the right, so that the amount stays in the middle. */}
      <div className="flex items-center justify-center gap-1 before:w-11">
        <span
          className={`flex min-w-0 items-baseline border-b-4 border-double border-current pb-0.5 whitespace-pre has-focus-visible:border-solid ${look}`}
          style={{ fontSize, lineHeight: 1.15 }}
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
        <IconButton
          icon="edit"
          label={t("editAmount")}
          onClick={() => input.current?.focus()}
          className="text-muted-foreground"
        />
      </div>
      <p
        id={`${id}-note`}
        className={`mt-2 min-h-5 text-small ${error ? "font-medium text-destructive" : "text-muted-foreground"}`}
      >
        {error ? (
          <span className="inline-flex gap-1.5 text-left">
            <span className="pt-0.5">
              <Icon name="warning" size={16} />
            </span>
            {error}
          </span>
        ) : (
          note
        )}
      </p>
    </div>
  );
}
