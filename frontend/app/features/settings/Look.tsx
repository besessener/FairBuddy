"use client";

import { CategoryIcon } from "../../components/CategoryIcon";
import { CheckRow } from "../../components/CheckRow";
import { ChoiceGroup } from "../../components/ChoiceGroup";
import { ColorChoice } from "../../components/ColorChoice";
import { useFormat, useT } from "../../hooks/i18n";
import { usePrefs } from "../../hooks/prefs";
import { common } from "../../lib/i18n/messages";
import { hasHaptics } from "../../lib/haptics";
import { ACCENTS, type Prefs, setPrefs } from "../../lib/prefs";
import { messages } from "./messages";
import { Section } from "./Section";

const SAMPLES = [
  { category: "food", amount: 4800 },
  { category: "groceries", amount: 2315 },
] as const;

/** What the choices do to a list. Only to look at. */
function Sample() {
  const t = useT(messages);
  const c = useT(common);
  const format = useFormat();
  return (
    <div
      aria-hidden="true"
      className="rounded-control border border-border bg-background px-3"
    >
      {SAMPLES.map(({ category, amount }) => (
        <div
          key={category}
          className="flex min-h-16 flex-wrap items-center gap-x-3 border-b py-2.5 compact:min-h-13 compact:py-1.5"
        >
          <CategoryIcon category={category} kind="expense" />
          <span className="min-w-0 flex-[1_1_6rem]">
            <span className="block truncate text-row">{t(category)}</span>
            <span className="block truncate text-small text-muted-foreground">
              {t("sampleNote")}
            </span>
          </span>
          <span className="text-row">{format.money(amount, "EUR")}</span>
        </div>
      ))}
      <div className="flex justify-end py-3">
        <span className="rounded-control bg-accent px-3 py-1.5 text-small font-semibold text-on-accent">
          {c("addExpense")}
        </span>
      </div>
    </div>
  );
}

export function Look() {
  const t = useT(messages);
  const { theme, accent, density, haptics } = usePrefs();
  const canVibrate = hasHaptics() && matchMedia("(pointer: coarse)").matches;
  return (
    <Section id="look">
      <div className="space-y-5 py-4">
        <ChoiceGroup
          legend={t("theme")}
          look="segments"
          value={theme}
          onChange={(value) => setPrefs({ theme: value as Prefs["theme"] })}
          options={(["system", "light", "dark"] as const).map((value) => ({
            value,
            label: t(value),
          }))}
        />
        <ColorChoice
          legend={t("accent")}
          value={accent}
          options={ACCENTS}
          onChange={(value) => setPrefs({ accent: value })}
        />
        <ChoiceGroup
          legend={t("density")}
          look="segments"
          value={density}
          onChange={(value) => setPrefs({ density: value as Prefs["density"] })}
          options={(["comfortable", "compact"] as const).map((value) => ({
            value,
            label: t(value),
          }))}
        />
        <Sample />
      </div>
      {canVibrate && (
        <CheckRow
          kind="switch"
          label={t("haptics")}
          hint={t("hapticsHint")}
          checked={haptics}
          onChange={(value) => setPrefs({ haptics: value })}
        />
      )}
    </Section>
  );
}
