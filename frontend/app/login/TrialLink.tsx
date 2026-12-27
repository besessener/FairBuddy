"use client";

import { Icon } from "../components/Icon";
import { useT } from "../hooks/translate";
import { groupsUrl } from "../lib/urls";
import { messages } from "./messages";

/** The same key as `useActions().startTrial()`, which this page does not load. */
const MODE_KEY = "fairbuddy.mode";

function hasTrial(): boolean {
  try {
    return localStorage.getItem(MODE_KEY) === "trial";
  } catch {
    return false;
  }
}

function startTrial(): void {
  try {
    localStorage.setItem(MODE_KEY, "trial");
  } catch {
    // Storage is blocked: the app asks to sign in again.
  }
}

/** A plain link: the fresh page starts in the trial. The main thing to do where there are no accounts. */
export function TrialLink({ isPrimary = false }: { isPrimary?: boolean }) {
  const t = useT(messages);
  return (
    <>
      <a
        href={groupsUrl()}
        onClick={startTrial}
        className={isPrimary ? "slab" : "word"}
      >
        {t(hasTrial() ? "toTrial" : "tryIt")}
        {isPrimary && <Icon name="arrow" size={24} />}
      </a>
      {!isPrimary && <p className="text-meta text-muted">{t("tryHint")}</p>}
    </>
  );
}
