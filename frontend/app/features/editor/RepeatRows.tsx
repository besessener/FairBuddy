"use client";

import { ChoiceGroup } from "../../components/ChoiceGroup";
import { TextField } from "../../components/TextField";
import { useSync } from "../../hooks/data";
import { useFormat, useLanguage, useT } from "../../hooks/i18n";
import type { Group, RuleInterval } from "../../lib/client";
import { todayLocal } from "../../lib/clock";
import { common } from "../../lib/i18n/messages";
import { messages } from "./messages";
import { nextOf, rhythm } from "./rhythm";
import type { DraftApi } from "./useEntryDraft";

const INTERVALS = ["never", "week", "month", "year"] as const;

/** Never, weekly, monthly, yearly, and until when. Says why when it is not possible. */
export function RepeatRows({ group, api }: { group: Group; api: DraftApi }) {
  const t = useT(messages);
  const c = useT(common);
  const format = useFormat();
  const language = useLanguage();
  const { online } = useSync();
  const { kind, currency, repeat, date } = api.draft;

  const blocked =
    kind === "refund"
      ? t("repeatNotBack")
      : currency !== group.currency
        ? t("repeatMainOnly", { currency: group.currency })
        : online
          ? null
          : c("needsConnection");
  if (blocked) return <p className="text-muted">{blocked}</p>;

  const sentence = () => {
    if (!repeat) return null;
    const { key, values } = rhythm(repeat.every, date, language);
    const next = nextOf(api.draft, todayLocal());
    return [
      t(key, values),
      next && t("nextTime", { date: format.date(next, "long") }),
    ]
      .filter(Boolean)
      .join(" ");
  };

  return (
    <div className="stack-4">
      <ChoiceGroup
        legend={t("repeat")}
        hideLegend
        look="words"
        value={repeat?.every ?? "never"}
        onChange={(every) =>
          api.set({
            repeat:
              every === "never"
                ? null
                : {
                    every: every as RuleInterval,
                    end: repeat?.end ?? null,
                  },
          })
        }
        options={INTERVALS.map((value) => ({ value, label: t(value) }))}
      />
      {repeat && (
        <>
          <p aria-live="polite" className="font-medium">
            {sentence()}
          </p>
          <TextField
            label={t("until")}
            name="end"
            type="date"
            value={repeat.end ?? ""}
            hint={repeat.end ? undefined : t("noEnd")}
            onChange={(end) =>
              api.set({ repeat: { ...repeat, end: end || null } })
            }
          />
        </>
      )}
    </div>
  );
}
