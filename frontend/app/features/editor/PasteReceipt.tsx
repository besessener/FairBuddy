"use client";

import { useEffect, useRef } from "react";

import { Button } from "../../components/Button";
import { TextField } from "../../components/TextField";
import { useFormat, useT } from "../../hooks/i18n";
import { announce } from "../../lib/announce";
import { withReceipt } from "../../lib/forms/draft";
import { readReceipt } from "../../lib/forms/receiptText";
import { common } from "../../lib/i18n/messages";
import { messages } from "./messages";
import { type DraftApi, focusField } from "./useEntryDraft";

/** The text of a receipt, as long as nobody has made items of it. It is part of the draft, so it is never lost. */
export function useReceipt(api: DraftApi) {
  const t = useT(messages);
  const { separator } = useFormat();
  const { draft } = api;
  const { split } = draft;
  const text = split.mode === "items" ? split.receipt : undefined;
  const receipt = text === undefined ? null : readReceipt(text, draft.currency);
  return {
    isOpen: receipt !== null,
    text: text ?? "",
    count: receipt?.items.length ?? 0,
    set: (next: string | undefined) =>
      api.set({ split: { ...split, receipt: next } }),
    /** False when there is no item in the text. */
    add: (): boolean => {
      if (!receipt?.items.length) {
        announce(t("pasteNothing"), true);
        focusField("split");
        return false;
      }
      const next = withReceipt(draft, receipt, separator);
      api.set({ split: next.split, amount: next.amount });
      announce(t("pastedCount", { count: receipt.items.length }));
      return true;
    },
  };
}

export function PasteReceipt({
  api,
  hasActions,
}: {
  api: DraftApi;
  /** False in a sheet, which has them at its top and bottom. */
  hasActions: boolean;
}) {
  const t = useT(messages);
  const c = useT(common);
  const { separator } = useFormat();
  const { text, count, set, add } = useReceipt(api);
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => field.current?.focus(), []);
  const hint = () => {
    if (text.trim() === "") return t("pasteHint");
    return count > 0 ? t("pasteFound", { count }) : t("pasteNothing");
  };
  return (
    <div className="stack-3">
      <TextField
        ref={field}
        label={t("pasteLabel")}
        name="receipt"
        data-field="split"
        multiline
        value={text}
        placeholder={`2 x Cola 7${separator}00\nPizza 11${separator}50`}
        hint={hint()}
        onChange={set}
      />
      {hasActions && (
        <div className="flex gap-x-6">
          <Button
            onClick={() => {
              set(undefined);
              focusField("split");
            }}
          >
            {c("cancel")}
          </Button>
          <Button variant="main" onClick={() => add() && focusField("split")}>
            {t("pasteAdd")}
          </Button>
        </div>
      )}
    </div>
  );
}
