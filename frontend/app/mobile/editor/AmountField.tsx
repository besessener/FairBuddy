"use client";

import { type KeyboardEvent, type RefObject, useEffect } from "react";

import { FieldError } from "../../components/FieldFrame";
import { fitNumber } from "../../components/fit";
import { symbolOf, typedAmount } from "../../features/editor/amountText";
import { messages } from "../../features/editor/messages";
import { RateLine } from "../../features/editor/RateLine";
import type { DraftApi } from "../../features/editor/useEntryDraft";
import { useFormat, useT } from "../../hooks/i18n";
import type { Group } from "../../lib/client";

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
    if (isWrong) return <FieldError text={problemText ?? ""} isAlert />;
    if (isForeign) return <RateLine group={group} api={api} onOpen={onRate} />;
    if (!resolved.calculated || resolved.amount === null) return null;
    return (
      <p className="text-muted figures">
        = {format.money(resolved.amount, currency)}
      </p>
    );
  };
  // "€54.00", but "54,00 €" and "CHF 54.00".
  const hasGap = !isBefore || symbol.length > 1;
  const { fontSize, ...lead } = fitNumber(
    [isBefore ? symbol : shown, isBefore ? shown : symbol].join(
      hasGap ? " " : "",
    ),
    6.25,
    0.15,
  );
  const sign = (
    <span aria-hidden="true" className={draft.amount ? "" : "text-muted"}>
      {symbol}
    </span>
  );

  return (
    <div className="@container pt-1">
      <label
        className={`flex cursor-text items-baseline text-number ${hasGap ? "gap-[0.19em]" : ""}`}
        // Lower screens keep room for the number pad.
        style={{
          ...lead,
          fontSize: `min(${fontSize}, max(2.5rem, 19svh - 3.8rem))`,
        }}
      >
        <span className="sr-only">{t("amount")}</span>
        {isBefore && sign}
        <span className="relative min-w-0">
          {/* Gives the input its width and its baseline; `field-sizing` is not everywhere yet. */}
          <span
            aria-hidden="true"
            className="invisible block overflow-hidden whitespace-pre"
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
            // A little wider than its text, or the spacing would cut off the last digit.
            className="absolute inset-y-0 left-0 w-[calc(100%+0.06em)] bg-transparent p-0 caret-ink outline-none selection:bg-line selection:text-ink placeholder:font-bold"
          />
        </span>
        {!isBefore && sign}
      </label>
      <div
        id="amount-line"
        className="flex min-h-5 items-center roomy:mt-1 roomy:min-h-6"
      >
        {line()}
      </div>
    </div>
  );
}
