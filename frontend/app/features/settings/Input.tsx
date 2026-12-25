"use client";

import { CheckRow } from "../../components/CheckRow";
import { useT } from "../../hooks/i18n";
import { usePrefs } from "../../hooks/prefs";
import { useLayout } from "../../hooks/screen";
import { hasHaptics } from "../../lib/haptics";
import { setPrefs } from "../../lib/prefs";
import { messages } from "./messages";
import { Section } from "./Section";

/** Only what this device can do; nothing at all where it can do neither. */
export function Input() {
  const t = useT(messages);
  const { haptics, keys } = usePrefs();
  const hasKeys = useLayout() === "desktop";
  const canVibrate = hasHaptics() && matchMedia("(pointer: coarse)").matches;
  if (!hasKeys && !canVibrate) return null;
  return (
    <Section id="input">
      {canVibrate && (
        <CheckRow
          kind="switch"
          label={t("haptics")}
          hint={t("hapticsHint")}
          checked={haptics}
          onChange={(value) => setPrefs({ haptics: value })}
        />
      )}
      {hasKeys && (
        <CheckRow
          kind="switch"
          label={t("keys")}
          hint={t("keysHint")}
          checked={keys}
          onChange={(value) => setPrefs({ keys: value })}
        />
      )}
    </Section>
  );
}
