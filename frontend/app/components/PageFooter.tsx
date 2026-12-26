"use client";

import { ChoiceGroup } from "./ChoiceGroup";
import { useLanguage } from "../hooks/language";
import { usePrefs } from "../hooks/prefs";
import type { Language } from "../lib/i18n/core";
import { type Prefs, setPrefs } from "../lib/prefs";
import { privacyUrl } from "../lib/urls";
import { Words } from "./Words";

const THEMES = {
  system: <Words en="System" de="System" />,
  light: <Words en="Light" de="Hell" />,
  dark: <Words en="Dark" de="Dunkel" />,
};

export function PageFooter({ privacy = true }: { privacy?: boolean }) {
  const language = useLanguage();
  const { theme } = usePrefs();
  return (
    <footer className="mt-12 flex flex-wrap items-center gap-x-8 gap-y-1 border-t py-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-meta">
      <ChoiceGroup
        legend={<Words en="Language" de="Sprache" />}
        hideLegend
        look="words"
        value={language}
        onChange={(lang) => setPrefs({ lang: lang as Language })}
        options={[
          { value: "en", label: <span lang="en">English</span> },
          { value: "de", label: <span lang="de">Deutsch</span> },
        ]}
      />
      <ChoiceGroup
        legend={<Words en="Theme" de="Darstellung" />}
        hideLegend
        look="words"
        value={theme}
        onChange={(next) => setPrefs({ theme: next as Prefs["theme"] })}
        options={Object.entries(THEMES).map(([value, label]) => ({
          value,
          label,
        }))}
      />
      {privacy && (
        <a href={privacyUrl()} className="word">
          <Words en="Privacy" de="Datenschutz" />
        </a>
      )}
      {process.env.NEXT_PUBLIC_LEGAL_URL && (
        <a href={process.env.NEXT_PUBLIC_LEGAL_URL} className="word">
          <Words en="Legal notice" de="Impressum" />
        </a>
      )}
    </footer>
  );
}
