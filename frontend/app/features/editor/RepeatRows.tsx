"use client";

import { ChoiceGroup } from "../../components/ChoiceGroup";
import { TextField } from "../../components/TextField";
import { useSync } from "../../hooks/data";
import { useFormat, useLanguage, useT } from "../../hooks/i18n";
import type { Group, RuleInterval } from "../../lib/client";
import { occurrence } from "../../lib/domain/schedule";
import { common } from "../../lib/i18n/messages";
import { messages } from "./messages";
import { rhythm } from "./rhythm";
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
  if (blocked) return <p className="text-muted-foreground">{blocked}</p>;

  const sentence = () => {
    if (!repeat) return null;
    const { key, values } = rhythm(repeat.every, date, language);
    const next = occurrence(date, repeat.every, 1);
    return [
      t(key, values),
      (!repeat.end || next <= repeat.end) &&
        t("nextTime", { date: format.date(next, "long") }),
    ]
      .filter(Boolean)
      .join(" ");
  };

  return (
    <div className="space-y-4">
      <ChoiceGroup
        legend={t("repeat")}
        hideLegend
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
          <p aria-live="polite">{sentence()}</p>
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
