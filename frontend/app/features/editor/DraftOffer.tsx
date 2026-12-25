"use client";

import { useFormat, useT } from "../../hooks/i18n";
import type { Group } from "../../lib/client";
import { resolve } from "../../lib/forms/draft";
import { messages } from "./messages";
import type { DraftApi } from "./useEntryDraft";

const ACTION = "word flex-none text-meta";

/** "Continue with €48.60?" Nothing while there is no draft from before. */
export function DraftOffer({ group, api }: { group: Group; api: DraftApi }) {
  const t = useT(messages);
  const format = useFormat();
  const { waiting } = api;
  if (!waiting) return null;
  const { amount } = resolve(waiting, group);
  const what =
    amount === null
      ? waiting.title || t("draftPlain")
      : format.money(amount, waiting.currency);
  return (
    <div
      role="group"
      aria-label={t("draftLabel")}
      className="bleed flex min-h-11 flex-wrap items-center gap-x-4 bg-wash px-(--m)"
    >
      <p className="mr-auto min-w-0 pt-1 pr-2 pb-1 text-meta font-medium wrap-anywhere">
        {waiting.stored ? t("draftChanges") : t("draft", { amount: what })}
      </p>
      <span className="ml-auto flex flex-wrap justify-end gap-x-4">
        <button
          type="button"
          onClick={api.resume}
          className={`${ACTION} word-main`}
        >
          {t("continue")}
        </button>
        <button type="button" onClick={api.startNew} className={ACTION}>
          {t(waiting.stored ? "discardChanges" : "startNew")}
        </button>
      </span>
    </div>
  );
}
