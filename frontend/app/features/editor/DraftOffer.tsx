"use client";

import { useFormat, useT } from "../../hooks/i18n";
import type { Group } from "../../lib/client";
import { resolve } from "../../lib/forms/draft";
import { messages } from "./messages";
import type { DraftApi } from "./useEntryDraft";

const ACTION =
  "min-h-11 flex-none rounded-control px-2 text-small font-semibold underline underline-offset-4";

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
      className="flex min-h-11 flex-wrap items-center rounded-control bg-muted pr-1 pl-3"
    >
      <p className="mr-auto min-w-0 pt-1 pr-2 pb-1 text-small font-medium wrap-anywhere">
        {waiting.stored ? t("draftChanges") : t("draft", { amount: what })}
      </p>
      <span className="ml-auto flex flex-wrap justify-end">
        <button type="button" onClick={api.resume} className={ACTION}>
          {t("continue")}
        </button>
        <button type="button" onClick={api.startNew} className={ACTION}>
          {t(waiting.stored ? "discardChanges" : "startNew")}
        </button>
      </span>
    </div>
  );
}
