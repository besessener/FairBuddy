"use client";

import { useId } from "react";

import { Icon } from "../../components/Icon";
import { useT } from "../../hooks/i18n";
import { CATEGORIES } from "../../lib/domain/limits";
import { categories, CATEGORY_EMOJI } from "../../lib/i18n/messages";
import { messages } from "./messages";
import type { DraftApi } from "./useEntryDraft";
import { useTap } from "./useTap";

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
  const { keys, isTap } = useTap();
  const pick = (category: (typeof CATEGORIES)[number]) => {
    api.set({ category });
    onDone?.();
  };
  return (
    <fieldset {...keys}>
      <legend className="sr-only">{t("chooseCategory")}</legend>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(9rem,100%),1fr))] gap-x-6">
        {CATEGORIES.map((category) => (
          <label
            key={category}
            className="focus-box flex min-h-12 cursor-pointer select-none items-center gap-3 border-b has-checked:font-bold"
          >
            <input
              type="radio"
              name={name}
              checked={category === api.draft.category}
              onChange={() => api.set({ category })}
              onClick={() => isTap() && pick(category)}
              className="sr-only"
            />
            <span aria-hidden="true" className="text-[1.375rem]">
              {CATEGORY_EMOJI[category]}
            </span>
            <span className="flex-1">{names(category)}</span>
            {category === api.draft.category && <Icon name="check" />}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
