"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";

import { ActionRow } from "../../components/ActionRow";
import { AppLink } from "../../components/AppLink";
import { useActions, useMode } from "../../hooks/data";
import { useT } from "../../hooks/i18n";
import { useOnlineOnly } from "../../hooks/online";
import { canUsePasskeys } from "../../lib/auth/passkeyMemory";
import { type Session, session } from "../../lib/auth/session";
import { common } from "../../lib/i18n/messages";
import { groupsUrl, loginUrl } from "../../lib/urls";
import { countPasskeys } from "../passkeys/count";
import { messages } from "./messages";
import { Section } from "./Section";

const EmailDialog = dynamic(
  () => import("./EmailDialog").then((module) => module.EmailDialog),
  { ssr: false },
);
const PasswordDialog = dynamic(
  () => import("./PasswordDialog").then((module) => module.PasswordDialog),
  { ssr: false },
);
const PasskeysDialog = dynamic(
  () =>
    import("../passkeys/PasskeysDialog").then(
      (module) => module.PasskeysDialog,
    ),
  { ssr: false },
);
const DeleteAccountDialog = dynamic(
  () =>
    import("./DeleteAccountDialog").then(
      (module) => module.DeleteAccountDialog,
    ),
  { ssr: false },
);
const SignOutDialog = dynamic(
  () =>
    import("../../components/SignOutDialog").then(
      (module) => module.SignOutDialog,
    ),
  { ssr: false },
);
const ConfirmDialog = dynamic(
  () =>
    import("../../components/ConfirmDialog").then(
      (module) => module.ConfirmDialog,
    ),
  { ssr: false },
);

type Open = "email" | "password" | "passkeys" | "out" | "everywhere" | "delete";

function SignedIn({ session }: { session: Session }) {
  const t = useT(messages);
  const { guard, blocked, online } = useOnlineOnly();
  const [email, setEmail] = useState("");
  /** Null when nobody can tell. */
  const [passkeys, setPasskeys] = useState<number | null>();
  const [open, setOpen] = useState<Open | null>(null);
  /** Just set, for as long as the dialogs after it are open. */
  const [password, setPassword] = useState<string>();
  const close = () => {
    setOpen(null);
    setPassword(undefined);
  };
  const isLeaving = open === "everywhere";
  /** Without a connection these say so instead. */
  const opens = (what: Open) => ({
    "aria-haspopup": "dialog" as const,
    "aria-disabled": blocked,
    onClick: () => guard(() => setOpen(what)),
  });

  useEffect(() => {
    let isGone = false;
    session.getEmail().then(
      (found) => !isGone && setEmail(found),
      // Offline nobody can tell; it is asked again with the connection.
      () => undefined,
    );
    return () => {
      isGone = true;
    };
  }, [session, online]);

  // Once more before signing out everywhere: somebody may have added one since.
  useEffect(() => {
    let isGone = false;
    void countPasskeys(session).then(
      (found) => !isGone && setPasskeys((known) => found ?? known ?? null),
    );
    return () => {
      isGone = true;
    };
  }, [session, online, isLeaving]);

  return (
    <Section id="account">
      <ActionRow
        {...opens("email")}
        title={t("email")}
        hint={email || "…"}
        aria-label={t("changeOf", { what: t("email") })}
      />
      <ActionRow
        {...opens("password")}
        title={t("password")}
        aria-label={t("changeOf", { what: t("password") })}
      />
      {(canUsePasskeys() || Boolean(passkeys)) && (
        <ActionRow
          {...opens("passkeys")}
          title={t("passkeys")}
          hint={
            passkeys === undefined
              ? "…"
              : passkeys === null
                ? t("passkeysHint")
                : passkeys === 0
                  ? t("noPasskeys")
                  : t("passkeyCount", { count: passkeys })
          }
        />
      )}
      <ActionRow
        title={t("signOut")}
        aria-haspopup="dialog"
        onClick={() => setOpen("out")}
      />
      <ActionRow
        {...opens("everywhere")}
        title={t("everywhere")}
        hint={t("everywhereHint")}
      />
      <ActionRow
        {...opens("delete")}
        danger
        title={t("deleteAccount")}
        hint={t("deleteAccountHint")}
      />
      {open === "email" && (
        <EmailDialog
          session={session}
          email={email}
          onChanged={setEmail}
          onClose={close}
        />
      )}
      {open === "password" && (
        <PasswordDialog
          session={session}
          email={email}
          onPasskeys={(next) => {
            setPassword(next);
            setOpen("passkeys");
          }}
          onClose={close}
        />
      )}
      {open === "passkeys" && (
        <PasskeysDialog
          session={session}
          password={password}
          onCount={setPasskeys}
          onEverywhere={() => setOpen("everywhere")}
          onClose={close}
        />
      )}
      {(open === "out" || open === "everywhere") && (
        <SignOutDialog
          everywhere={isLeaving}
          passkeys={isLeaving ? passkeys : 0}
          onPasskeys={() => setOpen("passkeys")}
          onClose={close}
        />
      )}
      {open === "delete" && (
        <DeleteAccountDialog session={session} email={email} onClose={close} />
      )}
    </Section>
  );
}

function Trial() {
  const t = useT(messages);
  const c = useT(common);
  const { endTrial } = useActions();
  const [isAsking, setIsAsking] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  return (
    <Section id="account">
      <div className="pt-2.5 pb-1">
        <p className="font-medium">{t("onlyHere")}</p>
        {session && (
          <>
            <p className="text-meta text-muted">{t("onlyHereHint")}</p>
            <AppLink
              href={loginUrl("signup", groupsUrl())}
              className="word word-main"
            >
              {c("createAccount")}
            </AppLink>
          </>
        )}
      </div>
      <ActionRow
        danger
        title={t("endTrial")}
        aria-haspopup="dialog"
        onClick={() => setIsAsking(true)}
      />
      {isAsking && (
        <ConfirmDialog
          title={t("endTrialTitle")}
          body={t("endTrialBody")}
          acknowledge={t("understand")}
          confirm={c("delete")}
          busy={isBusy}
          onConfirm={() => {
            setIsBusy(true);
            void endTrial();
          }}
          onClose={() => setIsAsking(false)}
        />
      )}
    </Section>
  );
}

/** The example has nothing to sign out of. */
export function Account() {
  const mode = useMode();
  if (mode === "trial") return <Trial />;
  return mode === "cloud" && session ? <SignedIn session={session} /> : null;
}
