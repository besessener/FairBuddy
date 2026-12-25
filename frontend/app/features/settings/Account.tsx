"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";

import { AppLink } from "../../components/AppLink";
import { Button } from "../../components/Button";
import { useActions, useMode } from "../../hooks/data";
import { useT } from "../../hooks/i18n";
import { useOnlineOnly } from "../../hooks/online";
import { type Session, session } from "../../lib/auth/session";
import { common } from "../../lib/i18n/messages";
import { groupsUrl, loginUrl } from "../../lib/urls";
import { messages } from "./messages";
import { Row, Section } from "./Section";

const EmailDialog = dynamic(
  () => import("./EmailDialog").then((module) => module.EmailDialog),
  { ssr: false },
);
const PasswordDialog = dynamic(
  () => import("./PasswordDialog").then((module) => module.PasswordDialog),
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

type Open = "email" | "password" | "out" | "everywhere" | "delete";

function SignedIn({ session }: { session: Session }) {
  const t = useT(messages);
  const { guard, blocked, online } = useOnlineOnly();
  const [email, setEmail] = useState("");
  const [open, setOpen] = useState<Open | null>(null);
  const close = () => setOpen(null);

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

  return (
    <Section id="account">
      <Row title={t("email")} hint={email || "…"}>
        <Button
          aria-disabled={blocked}
          aria-label={t("changeOf", { what: t("email") })}
          onClick={() => guard(() => setOpen("email"))}
        >
          {t("change")}
        </Button>
      </Row>
      <Row title={t("password")} hint={t("passwordHint")}>
        <Button
          aria-disabled={blocked}
          aria-label={t("changeOf", { what: t("password") })}
          onClick={() => guard(() => setOpen("password"))}
        >
          {t("change")}
        </Button>
      </Row>
      <Row title={t("signOut")}>
        <Button onClick={() => setOpen("out")}>{t("signOut")}</Button>
      </Row>
      <Row title={t("everywhere")} hint={t("everywhereHint")}>
        <Button
          aria-disabled={blocked}
          aria-label={t("everywhere")}
          onClick={() => guard(() => setOpen("everywhere"))}
        >
          {t("signOut")}
        </Button>
      </Row>
      <Row title={t("deleteAccount")} hint={t("deleteAccountHint")}>
        <Button
          variant="destructive"
          aria-disabled={blocked}
          onClick={() => guard(() => setOpen("delete"))}
        >
          {t("deleteAccount")}
        </Button>
      </Row>
      {open === "email" && (
        <EmailDialog session={session} onChanged={setEmail} onClose={close} />
      )}
      {open === "password" && (
        <PasswordDialog session={session} email={email} onClose={close} />
      )}
      {(open === "out" || open === "everywhere") && (
        <SignOutDialog everywhere={open === "everywhere"} onClose={close} />
      )}
      {open === "delete" && <DeleteAccountDialog onClose={close} />}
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
      <Row title={t("onlyHere")} hint={session ? t("onlyHereHint") : undefined}>
        {session && (
          <AppLink
            href={loginUrl("signup", groupsUrl())}
            className="button button-primary"
          >
            {c("createAccount")}
          </AppLink>
        )}
      </Row>
      <Row title={t("endTrial")}>
        <Button
          variant="destructive"
          aria-label={t("endTrial")}
          onClick={() => setIsAsking(true)}
        >
          {c("delete")}
        </Button>
      </Row>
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
