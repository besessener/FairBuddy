"use client";

import { Icon } from "../components/Icon";
import { groupsUrl, loginUrl } from "../lib/urls";
import { start } from "./messages";
import { bilingual } from "./words";

const say = bilingual(start);

const HAS_ACCOUNTS = Boolean(process.env.NEXT_PUBLIC_AUTH_URL);

/** The same key that `useActions().startTrial()` writes; the app reads it when it starts. */
function chooseTrial() {
  try {
    localStorage.setItem("fairbuddy.mode", "trial");
  } catch {
    // Storage is blocked: the sign-in page offers the trial again.
  }
}

/** Plain links: they load a fresh page, so the app starts in the chosen mode. */
export function StartLinks() {
  return (
    <div className="flex flex-col items-start gap-1">
      {HAS_ACCOUNTS && (
        <a href={loginUrl("signup")} className="slab">
          <span>{say((t) => t("withEmail"))}</span>
          <Icon name="arrow" />
        </a>
      )}
      <a
        href={groupsUrl()}
        onClick={chooseTrial}
        className={HAS_ACCOUNTS ? "word" : "slab"}
      >
        <span>{say((t) => t("tryIt"))}</span>
        {!HAS_ACCOUNTS && <Icon name="arrow" />}
      </a>
      <a href={groupsUrl({ demo: true })} className="word">
        {say((t) => t("example"))}
      </a>
    </div>
  );
}
