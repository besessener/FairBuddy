"use client";

import { type KeyboardEvent, type RefObject, useEffect } from "react";

import { Icon } from "../../components/Icon";
import {
  amountStep,
  symbolOf,
  typedAmount,
} from "../../features/editor/amountText";
import { messages } from "../../features/editor/messages";
import { RateLine } from "../../features/editor/RateLine";
import type { DraftApi } from "../../features/editor/useEntryDraft";
import { useFormat, useT } from "../../hooks/i18n";
import type { Group } from "../../lib/client";

const SIZES = {
  xl: "text-amount-xl",
  lg: "text-amount-lg",
  md: "text-title-lg text-[2rem]",
  sm: "text-title-lg text-[1.5rem]",
};

/** The amount, as wide as its text, over one line that says what it comes to or what is wrong. */
export function AmountField({
  group,
  api,
  input,
  hasPad,
  onEnter,
  onRate,
}: {
  group: Group;
  api: DraftApi;
  input: RefObject<HTMLInputElement | null>;
  /** The number pad of the page types; the system keyboard stays away. */
  hasPad: boolean;
  onEnter: () => void;
  onRate: () => void;
}) {
  const t = useT(messages);
  const format = useFormat();
  const { draft, resolved, problem, problemText } = api;
  const { currency } = draft;
  const { symbol, isBefore } = symbolOf(format, currency);
  const sum = resolved.amount ?? 0;
  const placeholder =
    draft.split.mode === "items" && sum > 0 ? format.plain(sum, currency) : "0";
  const shown = draft.amount || placeholder;
  const isWrong = problem?.field === "amount";
  const isForeign = currency !== group.currency;

  useEffect(() => {
    input.current?.focus({ preventScroll: true });
    input.current?.select();
  }, [input]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Enter" || event.metaKey || event.ctrlKey) return;
    event.preventDefault();
    onEnter();
  };

  const line = () => {
    if (isWrong)
      return (
        <p
          role="alert"
          className="flex items-center gap-1.5 text-small font-medium text-destructive"
        >
          <Icon name="warning" size={16} />
          {problemText}
        </p>
      );
    if (isForeign) return <RateLine group={group} api={api} onOpen={onRate} />;
    if (!resolved.calculated || resolved.amount === null) return null;
    return (
      <p className="text-small text-muted-foreground tabular-nums">
        = {format.money(resolved.amount, currency)}
      </p>
    );
  };
  const sign = (
    <span
      aria-hidden="true"
      className={draft.amount ? "" : "text-muted-foreground"}
    >
      {symbol}
    </span>
  );

  return (
    <div className="flex min-h-19 flex-col items-center justify-center [@media(height>=46.25rem)]:min-h-23.5">
      <label
        className={`flex max-w-full cursor-text items-baseline gap-1.5 ${SIZES[amountStep(symbol, shown)]} leading-none!`}
      >
        <span className="sr-only">{t("amount")}</span>
        {isBefore && sign}
        <span className="grid min-w-0">
          {/* Gives the grid the width of the text; `field-sizing` is not everywhere yet. */}
          <span
            aria-hidden="true"
            className="invisible col-start-1 row-start-1 overflow-hidden whitespace-pre"
          >
            {shown}
          </span>
          <input
            ref={input}
            data-field="amount"
            value={draft.amount}
            placeholder={placeholder}
            size={1}
            inputMode={hasPad ? "none" : "decimal"}
            autoComplete="off"
            enterKeyHint="next"
            aria-invalid={isWrong || undefined}
            aria-describedby="amount-line"
            onChange={(event) =>
              api.set({ amount: typedAmount(event.target.value) })
            }
            onKeyDown={onKeyDown}
            className="col-start-1 row-start-1 w-0 min-w-full bg-transparent p-0 caret-accent-text outline-none placeholder:text-muted-foreground"
          />
        </span>
        {!isBefore && sign}
      </label>
      <div id="amount-line" className="grid min-h-6 place-items-center">
        {line()}
      </div>
    </div>
  );
}
