"use client";

import { useFormat, useT } from "../hooks/i18n";
import type { Group } from "../lib/client";
import { todayLocal } from "../lib/clock";
import { categories, common, kinds } from "../lib/i18n/messages";
import type { Filters } from "../lib/ledger";
import { messages } from "./messages";
import { flip } from "../lib/filters";
import { periodOf } from "./view";

interface Part {
  name: string;
  /** What turns only this part off. */
  without: Partial<Filters>;
}

/** Each filter in words. */
export function useFilterParts(group: Group, filters: Filters): Part[] {
  const t = useT(messages);
  const c = useT(common);
  const category = useT(categories);
  const kind = useT(kinds);
  const format = useFormat();
  const { q, from, to } = filters;
  const period = periodOf(filters, todayLocal());
  const day = (date: string) => format.date(date, "long");
  const payer = group.members.find(({ id }) => id === filters.by);

  const parts: Part[] = [];
  if (q)
    parts.push({ name: t("quoted", { text: q }), without: { q: undefined } });
  for (const id of filters.cat ?? [])
    parts.push({ name: category(id), without: { cat: flip(filters.cat, id) } });
  if (payer) {
    const name = payer.id === group.me ? c("you") : payer.name;
    parts.push({ name: `${t("payer")}: ${name}`, without: { by: undefined } });
  }
  if (period !== "any") {
    const dates = [
      from && t("since", { date: day(from) }),
      to && t("until", { date: day(to) }),
    ].filter(Boolean);
    parts.push({
      name: period === "custom" ? dates.join(", ") : t(period),
      without: { from: undefined, to: undefined },
    });
  }
  for (const id of filters.kind ?? [])
    parts.push({ name: kind(id), without: { kind: flip(filters.kind, id) } });
  return parts;
}
