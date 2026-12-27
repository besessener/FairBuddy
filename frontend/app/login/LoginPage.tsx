"use client";

import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import {
  type ComponentProps,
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
import {
  canUsePasskeys,
  forgetPasskeys,
  knownPasskey,
} from "../lib/auth/passkeyMemory";
import { type Session, session } from "../lib/auth/session";
import { pushLayer } from "../lib/navigate";
import { joinUrl, safeNext } from "../lib/urls";
import { invitedTo } from "../join/invite";
import type { AfterReset as AfterResetType } from "./AfterReset";
import { Below } from "./Below";
import { CredentialsForm } from "./CredentialsForm";
import { LoginSkeleton } from "./LoginSkeleton";
import { messages } from "./messages";
import { NoInvite } from "./NoInvite";
import type { Reset } from "./others";
import { PasskeyForm } from "./PasskeyForm";
import {
  afterConfirm,
  afterForgot,
  modeOf,
  MODES,
  type Place,
  type Step,
} from "./steps";
import { TrialLink } from "./TrialLink";
import { useSignUp } from "./useSignUp";

const loadCodeForm = () =>
  import("./CodeForm").then((module) => module.CodeForm);
const loadForgotForm = () =>
  import("./ForgotForm").then((module) => module.ForgotForm);
const loadChooseForm = () =>
  import("./ChooseForm").then((module) => module.ChooseForm);
const CodeForm = dynamic(loadCodeForm, { ssr: false });
const ForgotForm = dynamic(loadForgotForm, { ssr: false });
const ChooseForm = dynamic(loadChooseForm, { ssr: false });

/** The password is changed by now, so a part that cannot be loaded must not stop anybody. */
function GoOn({ onDone }: { onDone: () => void }) {
  const goOn = useEffectEvent(onDone);
  useEffect(() => goOn(), []);
  return <LoginSkeleton />;
}
const loadAfterReset = () =>
  import("./AfterReset").then(
    (module) => module.AfterReset,
    () => GoOn,
  );
const AfterReset = dynamic<ComponentProps<typeof AfterResetType>>(
  loadAfterReset,
  { ssr: false, loading: () => <LoginSkeleton /> },
);

const NOTE = "bleed mb-5 bg-wash px-(--m) py-3";

/** What the account is for, after "Continue with email" in an invite. */
function Joining() {
  const t = useT(messages);
  const group = invitedTo();
  return (
    <div className={NOTE}>
      <p className="wrap-anywhere">
        {group ? t("joining", { group }) : t("joiningAny")}
      </p>
      <AppLink href={joinUrl()} className="word">
        {t("toInvite")}
      </AppLink>
    </div>
  );
}

/** What has just happened, or why somebody is here again. */
function Note({
  note,
  step,
  email,
}: Pick<Place, "note" | "step"> & { email: string }) {
  const t = useT(messages);
  const e = useT(authErrors);
  const say = () => {
    // What helps without an invite depends on where that leads. The usual text needs a form to ask with.
    if (note === "inviteNeeded" && step === "full") return t("inviteFull");
    if (note === "inviteNeeded" && step === "signup") return t("inviteUnknown");
    if (note === "noPasskey" || note === "inviteNeeded") return e(note);
    return note && t(note, { email });
  };
  const text = say();
  useEffect(() => {
    if (text) announce(text);
  }, [text]);
  return text && <p className="mb-5 text-body wrap-anywhere">{text}</p>;
}

/** An invite that has ended is nothing to go back to. */
function nextOf(params: URLSearchParams, invite: string | undefined) {
  const next = params.get("next");
  return !invite && safeNext(next) === joinUrl() ? null : next;
}

function Steps({
  session,
  onReset,
}: {
  session: Session;
  onReset: (reset: Reset | "busy" | null) => void;
}) {
  const t = useT(messages);
  const e = useT(authErrors);
  const params = useSearchParams();
  const mode = modeOf(params);
  const { ended } = useSyncExternalStore(session.subscribe, session.getState);
  const [email, setEmail] = useState("");
  /** Of the passkey on this device, until somebody wants to sign in another way. */
  const [known, setKnown] = useState(() =>
    canUsePasskeys() ? (knownPasskey()?.email ?? null) : null,
  );
  /** "Continue with email" leads to signing up, but whoever has a passkey here has an account. */
  const [isBack, setIsBack] = useState(mode === "signup" && known !== null);
  const [startAt, setStartAt] = useState<"email" | "password">();
  /** Set while a code is on its way, or when a code led back to signing in. */
  const [place, setPlace] = useState<Place | null>(null);
  const [placeMode, setPlaceMode] = useState(mode);
  if (placeMode !== mode) {
    setPlaceMode(mode);
    setPlace(null);
    setIsBack(false);
  }
  /** The address that nobody had confirmed when its password was forgotten. */
  const [unconfirmed, setUnconfirmed] = useState("");
  /** The password from our email, until it is replaced by one of their own. */
  const [start, setStart] = useState("");
  const { step: wanted, note } = place ?? {
    step: isBack ? "signin" : mode,
    note: null,
  };
  const { found, invite, limit, askAgain, dropInvite, passOver } = useSignUp(
    wanted === "signup",
  );
  const step = wanted === "signup" ? found : wanted;
  const next = nextOf(params, invite);
  const isJoining = safeNext(next) === joinUrl();
  // After a code the password is what is asked for.
  const withPasskey = step === "signin" && !place ? known : null;
  const isCode = step === "confirm" || step === "reset";
  const isBehind = isCode || step === "choose";
  useTitle(t(step ?? mode));

  // They are there before anybody needs them.
  useEffect(() => {
    Promise.all([loadCodeForm(), loadForgotForm(), loadChooseForm()]).catch(
      () => undefined,
    );
  }, []);
  useEffect(() => {
    if (mode === "forgot") void loadAfterReset();
  }, [mode]);

  // Back returns to the form before it.
  const leave = useEffectEvent(() => {
    if (isBehind) setPlace(null);
  });
  useEffect(() => {
    if (isBehind) return pushLayer(() => leave());
  }, [isBehind]);

  const heading = useRef<HTMLHeadingElement>(null);
  const shown = useRef<Step | "gone" | null>(step);
  useEffect(() => {
    // What had the focus is gone, too, even if the same step comes back.
    if (!step && shown.current) shown.current = "gone";
    if (!step || shown.current === step) return;
    // The field for the code takes the focus itself, and nothing moves it when the page opens.
    if (shown.current && !isCode) heading.current?.focus();
    shown.current = step;
  }, [step, isCode]);

  if (!step) return <LoginSkeleton />;
  return (
    <>
      <h1 ref={heading} tabIndex={-1} className="mb-5 text-title">
        {t(step)}
      </h1>
      {ended && !place && (
        <p className={NOTE}>
          {ended === "reload" ? t("reloaded") : e("sessionEnded")}
        </p>
      )}
      {isJoining && MODES.includes(step) && <Joining />}
      <Note note={note} step={step} email={email} />
      {step === "forgot" && (
        <ForgotForm
          session={session}
          email={email}
          onEmail={setEmail}
          onSent={(result) => {
            if (result === "confirm") setUnconfirmed(email);
            setPlace(afterForgot(result));
          }}
          onStartPassword={passOver}
        />
      )}
      {withPasskey && (
        <PasskeyForm
          session={session}
          email={withPasskey}
          onGone={() => {
            setEmail(withPasskey);
            setStartAt("password");
            setKnown(null);
            setPlace({ step: "signin", note: "noPasskey" });
          }}
          onPassword={() => {
            setEmail(withPasskey);
            setStartAt("password");
            setKnown(null);
          }}
          onOther={() => {
            forgetPasskeys();
            setEmail("");
            setStartAt("email");
            setKnown(null);
          }}
        />
      )}
      {(step === "signup" || (step === "signin" && !withPasskey)) && (
        <CredentialsForm
          session={session}
          mode={step}
          email={email}
          startAt={step === "signin" ? startAt : undefined}
          invite={invite}
          onEmail={setEmail}
          onCode={() => setPlace({ step: "confirm", note: "sent" })}
          onStart={(password) => {
            setStart(password);
            setPlace({ step: "choose", note: null });
          }}
          onStartEnded={passOver}
          onRefused={(reason) => {
            if (reason === "accountsFull") {
              return setPlace({ step: "full", note: null });
            }
            dropInvite();
            setPlace({ step: "signup", note: reason });
          }}
        />
      )}
      {(step === "ask" || step === "asked" || step === "full") && (
        <NoInvite
          step={step}
          limit={limit}
          email={email}
          onEmail={setEmail}
          onAsked={() => setPlace({ step: "asked", note: null })}
          onChanged={askAgain}
        />
      )}
      {step === "choose" && (
        <ChooseForm session={session} email={email} start={start} />
      )}
      {isCode && (
        <CodeForm
          // A new step wants a new code.
          key={step}
          session={session}
          step={step}
          email={email}
          isNew={email === unconfirmed}
          onReset={onReset}
          onPasswordNeeded={async () => {
            if (mode === "forgot") await session.forgot(email);
            setPlace(afterConfirm(mode));
          }}
        />
      )}

      <Below
        step={step}
        next={next}
        hasPasskey={withPasskey !== null}
        isJoining={isJoining}
        onBack={() => setPlace(null)}
        onSignUp={() => {
          setIsBack(false);
          setPlace(null);
        }}
      />
    </>
  );
}

function WithAccounts({ session }: { session: Session }) {
  const next = useSearchParams().get("next");
  const go = useGo();
  const { status } = useSyncExternalStore(session.subscribe, session.getState);
  const isInside = status === "signed-in";
  /** With the new password. Before going on there may be something to say, and then it is gone from the memory. */
  const [reset, setReset] = useState<Reset | "busy" | null>(null);
  // The next one to sign in may be somebody else.
  if (!isInside && reset && reset !== "busy") setReset(null);
  const isReady = isInside && !reset;
  // Never by loading a new page: without "Stay signed in" the session would be gone.
  const enter = useEffectEvent(
    () => void go(safeNext(next), { replace: true }),
  );
  useEffect(() => {
    if (isReady) enter();
  }, [isReady]);
  useLeaveDemo();
  if (isInside && reset && reset !== "busy") {
    return (
      <AfterReset
        session={session}
        reset={reset}
        onDone={() => setReset(null)}
      />
    );
  }
  return isInside ? (
    <LoginSkeleton />
  ) : (
    <Steps session={session} onReset={setReset} />
  );
}

function WithoutAccounts() {
  const t = useT(messages);
  return (
    <>
      <h1 className="text-title">{t("tryIt")}</h1>
      <p className="mt-3 mb-6 text-body">{t("noAccounts")}</p>
      <TrialLink isPrimary />
    </>
  );
}

export function LoginPage() {
  use(browser());
  return session ? <WithAccounts session={session} /> : <WithoutAccounts />;
}
