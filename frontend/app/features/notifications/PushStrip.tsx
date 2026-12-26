"use client";

import { useState } from "react";

import { Button } from "../../components/Button";
import { useT } from "../../hooks/translate";
import { session } from "../../lib/auth/session";
import { enablePush } from "../../lib/push";
import { showToast } from "../../lib/toast";
import { messages } from "./messages";

/** One quiet offer above the activity: whoever is there looks for news. */
export function PushStrip({ onDone }: { onDone: () => void }) {
  const t = useT(messages);
  const [isBusy, setIsBusy] = useState(false);
  const leave = () => {
    // The buttons go away.
    document
      .querySelector<HTMLElement>("main h1")
      ?.focus({ preventScroll: true });
    onDone();
  };
  const turnOn = async () => {
    setIsBusy(true);
    try {
      const answer = await enablePush(session!);
      // Whoever closes the question without an answer may still want them.
      if (answer !== "default") leave();
    } catch {
      showToast({ text: t("failed"), tone: "error" });
    }
    setIsBusy(false);
  };
  return (
    <section
      aria-label={t("title")}
      className="bleed mb-3 bg-wash px-(--m) pt-3"
    >
      <p>{t("offer")}</p>
      <div className="flex flex-wrap gap-x-6">
        <Button variant="main" busy={isBusy} onClick={turnOn}>
          {t("turnOn")}
        </Button>
        <Button onClick={leave}>{t("notNow")}</Button>
      </div>
    </section>
  );
}
