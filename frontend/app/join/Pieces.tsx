"use client";

import { EmptyState } from "../components/EmptyState";
import { GroupMark } from "../components/GroupMark";
import { useT } from "../hooks/translate";
import type { InvitePreview } from "../lib/client";
import { groupsUrl, landingUrl } from "../lib/urls";
import { AppLink } from "../components/AppLink";
import { messages } from "./messages";

export function InviteHead({
  invite,
  people,
}: {
  invite: InvitePreview;
  people?: number;
}) {
  const t = useT(messages);
  return (
    <div className="flex flex-col items-center text-center">
      <GroupMark group={{ ...invite, imageUrl: null }} size={64} />
      <p className="mt-4 text-body text-muted-foreground">
        {t("invites", { name: invite.invitedBy })}
      </p>
      <h1 tabIndex={-1} className="mt-1 text-title-lg wrap-anywhere">
        {invite.name}
      </h1>
      {people !== undefined && (
        <p className="mt-1 text-small text-muted-foreground">
          {t("people", { count: people })}
        </p>
      )}
    </div>
  );
}

/** Unknown, expired and reset codes look the same. */
export function InvalidInvite({ isSignedIn }: { isSignedIn: boolean }) {
  const t = useT(messages);
  return (
    <>
      <h1 className="sr-only">{t("title")}</h1>
      <EmptyState mark="🎟️" title={t("invalidTitle")} body={t("invalidBody")}>
        <AppLink
          href={isSignedIn ? groupsUrl() : landingUrl()}
          className="button"
        >
          {t(isSignedIn ? "toApp" : "toStart")}
        </AppLink>
      </EmptyState>
    </>
  );
}

export function JoinSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="flex min-h-[26rem] flex-col items-center gap-4"
    >
      <div className="bone size-16" />
      <div className="bone h-5 w-36" />
      <div className="bone h-8 w-56" />
      <div className="mt-6 bone h-14 w-full" />
      <div className="bone h-14 w-full" />
    </div>
  );
}
