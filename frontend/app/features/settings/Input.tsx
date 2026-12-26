"use client";

import { CheckRow } from "../../components/CheckRow";
import { useT } from "../../hooks/i18n";
import { usePrefs } from "../../hooks/prefs";
import { useLayout } from "../../hooks/screen";
import { setPrefs } from "../../lib/prefs";
import { messages } from "./messages";
import { Section } from "./Section";

/** The phone layout has no shortcuts. */
export function Input() {
  const t = useT(messages);
  const { keys } = usePrefs();
  if (useLayout() !== "desktop") return null;
  return (
    <Section id="input">
      <CheckRow
        kind="switch"
        label={t("keys")}
        hint={t("keysHint")}
        checked={keys}
        onChange={(value) => setPrefs({ keys: value })}
      />
    </Section>
  );
}
