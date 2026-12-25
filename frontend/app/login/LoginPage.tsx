"use client";

import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import {
  use,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { browser } from "react-dom";

import { AppLink } from "../components/AppLink";
import { useT } from "../hooks/translate";
import { useLeaveDemo } from "../hooks/leaveDemo";
import { useGo, useTitle } from "../hooks/screen";
import { announce } from "../lib/announce";
import { authErrors } from "../lib/auth/messages";
import { type Session, session } from "../lib/auth/session";
import { pushLayer } from "../lib/navigate";
import { joinUrl, loginUrl, safeNext } from "../lib/urls";
import { invitedTo } from "../join/invite";
import { CredentialsForm } from "./CredentialsForm";
import { LoginSkeleton } from "./LoginSkeleton";
import { messages } from "./messages";
import {
  afterConfirm,
  afterForgot,
  type Mode,
  modeOf,
  type Place,
} from "./steps";
import { TrialLink } from "./TrialLink";

const loadCodeForm = () =>
  import("./CodeForm").then((module) => module.CodeForm);
const loadForgotForm = () =>
  import("./ForgotForm").then((module) => module.ForgotForm);
const CodeForm = dynamic(loadCodeForm, { ssr: false });
const ForgotForm = dynamic(loadForgotForm, { ssr: false });

const LINK =
  "inline-flex min-h-11 items-center rounded-control px-1 text-body font-semibold underline underline-offset-4";

function ModeLink({ mode, next }: { mode: Mode; next: string | null }) {
  const t = useT(messages);
  return (
    <AppLink
      href={loginUrl(mode, next ?? undefined)}
      overlay="replace"
      className={LINK}
    >
      {t(mode)}
    </AppLink>
  );
}

const NOTE = "mb-5 rounded-control bg-muted px-4 py-3 text-body";

/** What the account is for, after "Continue with email" in an invite. */
function Joining() {
  const t = useT(messages);
  const group = invitedTo();
  return (
    <div className={NOTE}>
      <p className="wrap-anywhere">
        {group ? t("joining", { group }) : t("joiningAny")}
      </p>
      <AppLink href={joinUrl()} className={`${LINK} -mx-1`}>
        {t("toInvite")}
      </AppLink>
    </div>
  );
}

function Steps({ session }: { session: Session }) {
  const t = useT(messages);
  const e = useT(authErrors);
  const params = useSearchParams();
  const mode = modeOf(params);
  const next = params.get("next");
  const isJoining = safeNext(next) === joinUrl();
  const { ended } = useSyncExternalStore(session.subscribe, session.getState);
  const [email, setEmail] = useState("");
  /** Set while a code is on its way, or when a code led back to signing in. */
  const [place, setPlace] = useState<Place | null>(null);
  const [placeMode, setPlaceMode] = useState(mode);
  if (placeMode !== mode) {
    setPlaceMode(mode);
    setPlace(null);
  }
  const { step, note } = place ?? { step: mode, note: null };
  const isCode = step === "confirm" || step === "reset";
  useTitle(t(step));

  // They are there before anybody needs them.
  useEffect(() => {
    Promise.all([loadCodeForm(), loadForgotForm()]).catch(() => undefined);
  }, []);

  // Back returns from the code to the form before it.
  const leaveCode = useEffectEvent(() =>
    setPlace((now) =>
      now?.step === "confirm" || now?.step === "reset" ? null : now,
    ),
  );
  useEffect(() => {
    if (isCode) return pushLayer(() => leaveCode());
  }, [isCode]);

  const heading = useRef<HTMLHeadingElement>(null);
  const shown = useRef(step);
  useEffect(() => {
    if (shown.current === step) return;
    shown.current = step;
    // The field for the code takes the focus itself.
    if (!isCode) heading.current?.focus();
  }, [step, isCode]);
  const text = note && t(note, { email });
  useEffect(() => {
    if (text) announce(text);
  }, [text]);

  return (
    <>
      <h1 ref={heading} tabIndex={-1} className="mb-5 text-title-lg">
        {t(step)}
      </h1>
      {ended && !place && (
        <p className={NOTE}>
          {ended === "reload" ? t("reloaded") : e("sessionEnded")}
        </p>
      )}
      {isJoining && !isCode && <Joining />}
      {text && <p className="mb-5 text-body wrap-anywhere">{text}</p>}
      {step === "forgot" && (
        <ForgotForm
          session={session}
          email={email}
          onEmail={setEmail}
          onSent={(result) => setPlace(afterForgot(result))}
        />
      )}
      {(step === "signin" || step === "signup") && (
        <CredentialsForm
          session={session}
          mode={step}
          email={email}
          onEmail={setEmail}
          onCode={() => setPlace({ step: "confirm", note: "sent" })}
        />
      )}
      {isCode && (
        <CodeForm
          // A new step wants a new code.
          key={step}
          session={session}
          step={step}
          email={email}
          onPasswordNeeded={async () => {
            if (mode === "forgot") await session.forgot(email);
            setPlace(afterConfirm(mode));
          }}
        />
      )}

      <div className="mt-4 text-center text-body text-muted-foreground">
        {isCode ? (
          <>
            <p className="text-balance">{t("spam")}</p>
            <button
              type="button"
              onClick={() => setPlace(null)}
              className={`${LINK} text-foreground`}
            >
              {t("wrongAddress")}
            </button>
          </>
        ) : step === "signin" ? (
          <div className="text-foreground">
            <p>
              <ModeLink mode="forgot" next={next} />
            </p>
            <p>
              {t("noAccount")} <ModeLink mode="signup" next={next} />
            </p>
          </div>
        ) : (
          <p className="text-foreground">
            {step === "signup" && t("hasAccount")}{" "}
            <ModeLink mode="signin" next={next} />
          </p>
        )}
      </div>
      {step !== "forgot" && !isCode && !isJoining && (
        <div className="mt-6 border-t pt-6">
          <TrialLink />
        </div>
      )}
    </>
  );
}

function WithAccounts({ session }: { session: Session }) {
  const next = useSearchParams().get("next");
  const go = useGo();
  const { status } = useSyncExternalStore(session.subscribe, session.getState);
  const isInside = status === "signed-in";
  // Never by loading a new page: without "Stay signed in" the session would be gone.
  const enter = useEffectEvent(
    () => void go(safeNext(next), { replace: true }),
  );
  useEffect(() => {
    if (isInside) enter();
  }, [isInside]);
  useLeaveDemo();
  return isInside ? <LoginSkeleton /> : <Steps session={session} />;
}

function WithoutAccounts() {
  const t = useT(messages);
  return (
    <>
      <h1 className="text-title-lg">{t("tryIt")}</h1>
      <p className="mt-3 mb-6 text-body">{t("noAccounts")}</p>
      <TrialLink isPrimary />
    </>
  );
}

export function LoginPage() {
  use(browser());
  return session ? <WithAccounts session={session} /> : <WithoutAccounts />;
}
