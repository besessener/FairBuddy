"use client";

import dynamic from "next/dynamic";
import { useState } from "react";

import { AppLink } from "../../components/AppLink";
import { Button } from "../../components/Button";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { Dialog } from "../../components/Dialog";
import { ErrorBlock } from "../../components/ErrorBlock";
import { QrCode } from "../../components/QrCode";
import { useActions, useResource, useSync } from "../../hooks/data";
import { useFormat, useT } from "../../hooks/i18n";
import { session } from "../../lib/auth/session";
import type { Group, Invite, MemberId } from "../../lib/client";
import { common } from "../../lib/i18n/messages";
import { hasShareSheet, shareOrCopy } from "../../lib/share";
import { showToast } from "../../lib/toast";
import { groupsUrl, inviteUrl, loginUrl } from "../../lib/urls";
import { messages } from "./messages";

const AddPeopleDialog = dynamic(
  () =>
    import("../member/AddPeopleDialog").then(
      (module) => module.AddPeopleDialog,
    ),
  { ssr: false },
);

/** In the trial nobody can join, but names work. */
function NeedsAccount({ onAdd }: { onAdd: () => void }) {
  const t = useT(messages);
  const c = useT(common);
  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <p className="text-body">{t("byName")}</p>
        <Button full icon="plus" onClick={onAdd}>
          {t("addPeople")}
        </Button>
      </div>
      <div className="space-y-3 border-t pt-5">
        <p className="text-body">
          {session ? c("needsAccount") : t("noAccounts")}
        </p>
        {session && (
          <AppLink
            // Not this group: it has another address once it is in the account, and there somebody asks to move it.
            href={loginUrl("signup", groupsUrl())}
            className="button w-full"
          >
            {c("createAccount")}
          </AppLink>
        )}
      </div>
    </div>
  );
}

function Link({
  group,
  spot,
  invite,
  onReset,
}: {
  group: Group;
  spot?: MemberId;
  invite: Invite;
  onReset: () => void;
}) {
  const t = useT(messages);
  const format = useFormat();
  const member = group.members.find(({ id }) => id === spot);
  const isOwner = group.members.some(
    ({ id, owner }) => owner && id === group.me,
  );
  const url = inviteUrl(invite.code, spot);

  const share = async () => {
    const result = await shareOrCopy({
      text: t("shareText", { group: group.name }),
      url,
    });
    if (result === "copied") showToast({ text: t("copied") });
    if (result === "failed")
      showToast({ text: t("copyFailed"), tone: "error" });
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      showToast({ text: t("copied") });
    } catch {
      showToast({ text: t("copyFailed"), tone: "error" });
    }
  };
  const canShare = hasShareSheet();

  return (
    <div className="space-y-4">
      {member && (
        <p className="text-body">{t("spot", { name: member.name })}</p>
      )}
      <QrCode
        data={url}
        label={t("code", { group: group.name })}
        caption={t("scan")}
      />
      <div className={canShare ? "grid gap-3 min-[22.5rem]:grid-cols-2" : ""}>
        {canShare && (
          <Button
            data-focus-first
            variant="primary"
            icon="share"
            onClick={share}
          >
            {t("share")}
          </Button>
        )}
        <Button
          data-focus-first
          full
          variant={canShare ? "secondary" : "primary"}
          icon="copy"
          onClick={copy}
        >
          {t("copy")}
        </Button>
      </div>
      <p className="rounded-control bg-muted p-3 text-small wrap-anywhere select-all">
        {url}
      </p>
      <p className="text-small text-muted-foreground">
        {t("until", {
          date: format.date(invite.expiresAt.slice(0, 10), "long"),
        })}
      </p>
      {isOwner && (
        <Button
          variant="quiet"
          icon="repeat"
          className="-ml-3"
          onClick={onReset}
        >
          {t("reset")}
        </Button>
      )}
    </div>
  );
}

function ResetDialog({
  group,
  onClose,
}: {
  group: Group;
  onClose: () => void;
}) {
  const t = useT(messages);
  const { run } = useActions();
  const [status, setStatus] = useState<"idle" | "busy" | "failed">("idle");
  const reset = async () => {
    setStatus("busy");
    try {
      await run((client) => client.getInvite(group.id, true));
      showToast({ text: t("resetDone") });
      onClose();
    } catch {
      setStatus("failed");
    }
  };
  return (
    <ConfirmDialog
      title={t("resetTitle")}
      body={t("resetBody")}
      confirm={t("reset")}
      busy={status === "busy"}
      error={status === "failed" ? t("failed") : undefined}
      onConfirm={reset}
      onClose={onClose}
    />
  );
}

export function InviteDialog({
  group,
  spot,
  onClose,
}: {
  group: Group;
  /** An open spot that whoever comes takes over. */
  spot?: MemberId;
  onClose: () => void;
}) {
  const t = useT(messages);
  const { mode, online } = useSync();
  const isLocal = mode !== "cloud";
  const [view, setView] = useState<"link" | "reset" | "people">("link");
  const { status, data, reload } = useResource(
    isLocal ? "none" : `invite:${group.id}`,
    async (client) => (isLocal ? null : client.getInvite(group.id, false)),
  );
  if (view === "people")
    return <AddPeopleDialog group={group} onClose={onClose} />;
  if (view === "reset")
    return <ResetDialog group={group} onClose={() => setView("link")} />;

  const member = group.members.find(({ id }) => id === spot);
  return (
    <Dialog
      title={
        member
          ? t("titleSpot", { name: member.name })
          : t("title", { group: group.name })
      }
      onClose={onClose}
    >
      {isLocal ? (
        <NeedsAccount onAdd={() => setView("people")} />
      ) : data ? (
        <Link
          group={group}
          spot={spot}
          invite={data}
          onReset={() => setView("reset")}
        />
      ) : status === "failed" ? (
        <ErrorBlock title={t(online ? "failed" : "offline")} onRetry={reload} />
      ) : (
        <div aria-busy="true" className="space-y-4">
          <div className="bone mx-auto aspect-square w-full max-w-80 md:max-w-70" />
          <div className="bone h-14" />
          <div className="bone h-16" />
        </div>
      )}
    </Dialog>
  );
}
