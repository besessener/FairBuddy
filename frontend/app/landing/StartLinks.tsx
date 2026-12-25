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

// Plain links: they load a fresh page, so the app starts in the chosen mode.

/** For somebody who is back. */
export function SignInLink() {
  return (
    HAS_ACCOUNTS && (
      <a
        href={loginUrl("signin")}
        // Beside the logo, which keeps its size, it has to fit with very large text, too.
        className="word text-[min(1rem,8vw)]"
      >
        {say((t) => t("signIn"))}
      </a>
    )
  );
}

/** The next step at the foot of the coloured area. Its box above takes taps, too. */
export function StartLink() {
  return (
    <a
      href={HAS_ACCOUNTS ? loginUrl("signup") : groupsUrl()}
      onClick={HAS_ACCOUNTS ? undefined : chooseTrial}
      className="edged flex min-h-14 items-center justify-between gap-3 border-t border-on text-go after:absolute after:inset-0 lg:mt-2 lg:min-h-16 lg:text-head"
    >
      <span>{say((t) => t(HAS_ACCOUNTS ? "withEmail" : "tryIt"))}</span>
      <Icon name="arrow" size={24} />
    </a>
  );
}

export function OtherLinks() {
  return (
    <div className="flex flex-col items-start">
      {HAS_ACCOUNTS && (
        <a href={groupsUrl()} onClick={chooseTrial} className="word word-main">
          {say((t) => t("tryIt"))}
        </a>
      )}
      <a href={groupsUrl({ demo: true })} className="word">
        {say((t) => t("example"))}
      </a>
    </div>
  );
}
