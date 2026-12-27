"use client";

import { AppLink } from "../components/AppLink";
import { useT } from "../hooks/translate";
import { loginUrl } from "../lib/urls";
import { messages } from "./messages";
import type { Mode, Step } from "./steps";
import { TrialLink } from "./TrialLink";

function ModeLink({
  mode,
  next,
  onClick,
}: {
  mode: Mode;
  next: string | null;
  onClick?: () => void;
}) {
  const t = useT(messages);
  return (
    <AppLink
      href={loginUrl(mode, next ?? undefined)}
      overlay="replace"
      onClick={onClick}
      className="word"
    >
      {t(mode)}
    </AppLink>
  );
}

/** The other ways, below the form of this step. */
export function Below({
  step,
  next,
  hasPasskey,
  isJoining,
  onBack,
  onSignUp,
}: {
  step: Step;
  next: string | null;
  /** The form is the one for the passkey of this device. */
  hasPasskey: boolean;
  /** Without an account nobody can join a group. */
  isJoining: boolean;
  onBack: () => void;
  onSignUp: () => void;
}) {
  const t = useT(messages);
  const back = (text: "wrongAddress" | "another") => (
    <button type="button" onClick={onBack} className="word">
      {t(text)}
    </button>
  );
  if (step === "confirm" || step === "reset") {
    return (
      <div className="mt-4">
        <p className="text-meta text-muted">{t("spam")}</p>
        {back("wrongAddress")}
      </div>
    );
  }
  if (step === "choose") return <div className="mt-4">{back("another")}</div>;
  /** Whoever finds no room gets the same offer above, as the main one. */
  const offersTrial =
    step === "ask" ||
    step === "asked" ||
    ((step === "signin" || step === "signup") && !isJoining);
  return (
    <>
      <div className="mt-4">
        {step === "signin" && !hasPasskey && (
          <p>
            <ModeLink mode="forgot" next={next} />
          </p>
        )}
        {step === "asked" && back("wrongAddress")}
        {step === "signin" ? (
          <p>
            {t("noAccount")}{" "}
            <ModeLink mode="signup" next={next} onClick={onSignUp} />
          </p>
        ) : (
          <p>
            {step !== "forgot" && step !== "asked" && t("hasAccount")}{" "}
            <ModeLink mode="signin" next={next} />
          </p>
        )}
      </div>
      {offersTrial && (
        <div className="mt-3">
          <TrialLink />
        </div>
      )}
    </>
  );
}
