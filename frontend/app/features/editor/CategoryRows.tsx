"use client";

import { useId } from "react";

import { useT } from "../../hooks/i18n";
import { CATEGORIES } from "../../lib/domain/limits";
import { categories, CATEGORY_EMOJI } from "../../lib/i18n/messages";
import { messages } from "./messages";
import type { DraftApi } from "./useEntryDraft";

export function CategoryRows({
  api,
  onDone,
}: {
  api: DraftApi;
  onDone?: () => void;
}) {
  const t = useT(messages);
  const names = useT(categories);
  const name = useId();
  const pick = (category: (typeof CATEGORIES)[number]) => {
    api.set({ category });
    onDone?.();
  };
  return (
    <fieldset>
      <legend className="sr-only">{t("chooseCategory")}</legend>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(9.5rem,1fr))] gap-2">
        {CATEGORIES.map((category) => (
          <label
            key={category}
            className="chip min-h-14 select-none justify-start rounded-control px-2.5 text-left text-body"
          >
            <input
              type="radio"
              name={name}
              checked={category === api.draft.category}
              onChange={() => api.set({ category })}
              onClick={(event) => event.detail > 0 && pick(category)}
              className="sr-only"
            />
            <span aria-hidden="true" className="text-[1.375rem]">
              {CATEGORY_EMOJI[category]}
            </span>
            {names(category)}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
