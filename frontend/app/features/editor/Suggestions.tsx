"use client";

import { useDeferredValue, useMemo } from "react";

import { useHeldGroup } from "../../hooks/data";
import { useFormat, useT } from "../../hooks/i18n";
import type { Group } from "../../lib/client";
import { todayLocal } from "../../lib/clock";
import {
  type Suggestion,
  suggestions,
  withSuggestion,
} from "../../lib/forms/suggestions";
import { CATEGORY_EMOJI } from "../../lib/i18n/messages";
import { messages } from "./messages";
import { type DraftApi, focusField } from "./useEntryDraft";

/** Titles this group has used; one tap fills title, category and split. */
export function Suggestions({ group, api }: { group: Group; api: DraftApi }) {
  const t = useT(messages);
  const { separator } = useFormat();
  // Goes through all entries, so it happens neither with every key nor while something is saved.
  const held = useDeferredValue(useHeldGroup(group.id));
  const known = held.group ?? group;
  const { kind, title } = api.draft;
  const found = useMemo(() => {
    const starters: Suggestion[] = [
      { title: t("starterGroceries"), category: "groceries", split: null },
      { title: t("starterDinner"), category: "food", split: null },
      { title: t("starterCoffee"), category: "food", split: null },
      { title: t("starterTransport"), category: "transport", split: null },
    ];
    return suggestions(
      held.entries,
      known,
      { kind, title },
      todayLocal(),
      starters,
    );
  }, [held.entries, known, kind, title, t]);

  const pick = (suggestion: Suggestion) => {
    const next = withSuggestion(api.draft, suggestion, group, separator);
    const { title, category, categoryChosen, split, splitChosen } = next;
    api.set({ title, category, categoryChosen, split, splitChosen });
    focusField("amount");
  };

  if (found.length === 0) return null;
  return (
    <div
      role="group"
      aria-label={t("suggestions")}
      className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:flex-wrap md:overflow-visible md:px-0"
    >
      {found.map((suggestion) => (
        <button
          key={suggestion.title}
          type="button"
          // Keeps the focus in the title, or the row could go away under the finger.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => pick(suggestion)}
          className="chip flex-none whitespace-nowrap focus-visible:-outline-offset-2"
        >
          <span aria-hidden="true">{CATEGORY_EMOJI[suggestion.category]}</span>
          {suggestion.title}
        </button>
      ))}
    </div>
  );
}
