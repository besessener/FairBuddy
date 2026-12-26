"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { flushSync } from "react-dom";

import { AppLink } from "../../components/AppLink";
import { Button } from "../../components/Button";
import { Slab } from "../../components/Slab";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { Dialog } from "../../components/Dialog";
import { ErrorBlock } from "../../components/ErrorBlock";
import { StickyFoot } from "../../components/Foot";
import { QrCode } from "../../components/QrCode";
import { useActions, useResource, useSync } from "../../hooks/data";
import { useFormat, useT } from "../../hooks/i18n";
import { session } from "../../lib/auth/session";
import type { Group, Invite, MemberId } from "../../lib/client";
import { isOwner } from "../../lib/groupList";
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
    <div className="flex min-h-full flex-col">
      <div className="stack-3 flex-1">
        <p>{t("byName")}</p>
        <p>{t(session ? "byLink" : "noAccounts")}</p>
      </div>
      <StickyFoot
        words={
          session && (
            <AppLink
              // Not this group: it has another address once it is in the account, and there somebody asks to move it.
              href={loginUrl("signup", groupsUrl())}
              className="word"
            >
              {c("createAccount")}
            </AppLink>
          )
        }
      >
        <Slab data-focus-first icon="plus" onClick={onAdd}>
          {t("addPeople")}
        </Slab>
      </StickyFoot>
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
    <div className="flex min-h-full flex-col">
      <div className="stack-4 flex-1">
        {member && <p>{t("spot", { name: member.name })}</p>}
        <QrCode
          data={url}
          label={t("code", { group: group.name })}
          caption={t("scan")}
          width={12}
        />
        <div>
          <p>
            {t("until", {
              date: format.date(invite.expiresAt.slice(0, 10), "long"),
            })}
          </p>
          <p className="mt-1 text-meta wrap-anywhere text-muted select-all">
            {url}
          </p>
          {isOwner(group) && <Button onClick={onReset}>{t("reset")}</Button>}
        </div>
      </div>
      <StickyFoot
        words={
          canShare && (
            <Button icon="copy" onClick={copy}>
              {t("copy")}
            </Button>
          )
        }
      >
        <Slab
          data-focus-first
          icon={canShare ? "share" : "copy"}
          onClick={canShare ? share : copy}
        >
          {t(canShare ? "share" : "copy")}
        </Slab>
      </StickyFoot>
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
      // The dialog with the link first: one that opens after the message would hide it.
      flushSync(onClose);
      showToast({ text: t("resetDone") });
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
        <div aria-busy="true" className="stack-4">
          <div className="bone aspect-square w-48 max-w-full" />
          <div className="bone h-11" />
          <div className="bone h-14" />
        </div>
      )}
    </Dialog>
  );
}
