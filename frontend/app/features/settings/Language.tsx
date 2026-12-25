"use client";

import { ChoiceGroup } from "../../components/ChoiceGroup";
import { SelectField } from "../../components/SelectField";
import { useActions, useAppState } from "../../hooks/data";
import { useFormat, useLanguage, useT } from "../../hooks/i18n";
import { useOnlineOnly } from "../../hooks/online";
import type { Language as Code } from "../../lib/i18n/core";
import { setPrefs } from "../../lib/prefs";
import { currencyOptions, likelyCurrencies } from "../newGroup/currencies";
import { messages } from "./messages";
import { Section } from "./Section";

/** Every language in its own words. */
const LANGUAGES: { value: Code; label: string }[] = [
  { value: "en", label: "English" },
  { value: "de", label: "Deutsch" },
];

export function Language() {
  const t = useT(messages);
  const format = useFormat();
  const language = useLanguage();
  const profile = useAppState((state) => state.profile);
  const groups = useAppState((state) => state.groups);
  const { putProfile } = useActions();
  const { guard } = useOnlineOnly();
  return (
    <Section id="language">
      <div className="max-w-96 space-y-5 pt-2">
        <ChoiceGroup
          legend={t("languageName")}
          look="words"
          value={language}
          onChange={(value) => setPrefs({ lang: value as Code })}
          options={LANGUAGES.map(({ value, label }) => ({
            value,
            label: <span lang={value}>{label}</span>,
          }))}
        />
        {profile && (
          <SelectField
            label={t("currency")}
            name="currency"
            value={profile.currency}
            onChange={(currency) =>
              guard(() => putProfile({ ...profile, currency }))
            }
            options={currencyOptions(
              likelyCurrencies(profile.currency, Object.values(groups)),
              format.currencyName,
              { likely: t("likely"), all: t("all") },
            )}
          />
        )}
      </div>
    </Section>
  );
}
