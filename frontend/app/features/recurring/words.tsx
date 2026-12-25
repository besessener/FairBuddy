"use client";

import { useFormat, useLanguage, useT } from "../../hooks/i18n";
import type { Rule } from "../../lib/client";
import { categories } from "../../lib/i18n/messages";
import { rhythm } from "../editor/rhythm";
import { messages } from "./messages";

/** What repeats and when, in words. */
export function useWords() {
  const t = useT(messages);
  const c = useT(categories);
  const format = useFormat();
  const language = useLanguage();
  return {
    title: ({ template }: Rule) => template.title || c(template.category),
    schedule: ({
      every,
      start,
      end,
    }: Pick<Rule, "every" | "start" | "end">) => {
      const { key, values } = rhythm(every, start, language);
      const until = end ? `, ${t("until", { date: format.date(end) })}` : "";
      return t(key, values) + until;
    },
  };
}
