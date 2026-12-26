"use client";

import { CategoryIcon } from "../../components/CategoryIcon";
import { CheckRow } from "../../components/CheckRow";
import { ChoiceGroup } from "../../components/ChoiceGroup";
import { ColorChoice } from "../../components/ColorChoice";
import { useFormat, useT } from "../../hooks/i18n";
import { usePrefs } from "../../hooks/prefs";
import { hasHaptics } from "../../lib/haptics";
import { ACCENTS, type Prefs, setPrefs } from "../../lib/prefs";
import { messages } from "./messages";
import { Section } from "./Section";

const SAMPLES = [
  { category: "food", amount: 4800 },
  { category: "groceries", amount: 2315 },
] as const;

/** How close the rows of a list stand. Only to look at. */
function Sample() {
  const t = useT(messages);
  const format = useFormat();
  return (
    <div aria-hidden="true" className="bleed divide-y bg-wash px-(--m)">
      {SAMPLES.map(({ category, amount }) => (
        <div
          key={category}
          className="flex min-h-15 flex-wrap items-center gap-x-3 py-2.5 compact:min-h-13 compact:py-1.5"
        >
          <CategoryIcon category={category} kind="expense" />
          <span className="min-w-0 flex-[1_1_6rem]">
            <span className="block truncate font-medium">{t(category)}</span>
            <span className="block truncate text-meta text-muted">
              {t("sampleNote")}
            </span>
          </span>
          <span className="ml-auto font-bold figures">
            {format.money(amount, "EUR")}
          </span>
        </div>
      ))}
    </div>
  );
}

export function Look() {
  const t = useT(messages);
  const { theme, accent, density, haptics } = usePrefs();
  const canVibrate = hasHaptics() && matchMedia("(pointer: coarse)").matches;
  return (
    <Section id="look">
      <div className="stack-5 pt-2 pb-5">
        <ChoiceGroup
          legend={t("theme")}
          look="words"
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
          nameOf={(color) => t(`accent-${color}`)}
          onChange={(value) => setPrefs({ accent: value })}
        />
        <ChoiceGroup
          legend={t("density")}
          look="words"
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
