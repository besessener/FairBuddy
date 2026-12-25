"use client";

import dynamic from "next/dynamic";
import { use, useSyncExternalStore } from "react";
import { browser } from "react-dom";

import { useT } from "../hooks/translate";
import { useLeaveDemo } from "../hooks/leaveDemo";
import { useTitle } from "../hooks/title";
import { type Session, session } from "../lib/auth/session";
import { useInvite } from "./invite";
import { messages } from "./messages";
import { InvalidInvite, JoinSkeleton } from "./Pieces";
import { Preview } from "./Preview";

/** Brings the whole data layer, which nobody needs before signing in. */
const JoinForm = dynamic(
  () => import("./JoinForm").then((module) => module.JoinForm),
  { ssr: false, loading: JoinSkeleton },
);

function Invite({ session }: { session: Session }) {
  const { status } = useSyncExternalStore(session.subscribe, session.getState);
  const invite = useInvite();
  const isSignedIn = status === "signed-in";
  if (!invite) return <InvalidInvite isSignedIn={isSignedIn} />;
  return isSignedIn ? (
    <JoinForm key={invite.code} {...invite} />
  ) : (
    <Preview key={invite.code} code={invite.code} />
  );
}

export function JoinPage() {
  use(browser());
  const t = useT(messages);
  useTitle(t("title"));
  useLeaveDemo();
  if (session) return <Invite session={session} />;
  return (
    <>
      <h1 className="text-title-lg">{t("title")}</h1>
      <p className="mt-3 text-body">{t("noAccounts")}</p>
    </>
  );
}
