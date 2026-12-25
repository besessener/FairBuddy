"use client";

import dynamic from "next/dynamic";
import { useState } from "react";

import { Avatar } from "../../components/Avatar";
import { Button } from "../../components/Button";
import { Icon, type IconName } from "../../components/Icon";
import { Menu } from "../../components/Menu";
import { Money } from "../../components/Money";
import { useActions } from "../../hooks/data";
import { useT } from "../../hooks/i18n";
import { useOnlineOnly } from "../../hooks/online";
import type { Group, Member } from "../../lib/client";
import { errors } from "../../lib/i18n/errors";
import { common } from "../../lib/i18n/messages";
import { showToast } from "../../lib/toast";
import { Card } from "./Card";
import { RemoveDialog, RenameDialog, SettleFirstDialog } from "./MemberDialogs";
import {
  actionsFor,
  type MemberAction,
  removalOf,
  sortMembers,
} from "./members";
import { messages } from "./messages";

const AddPeopleDialog = dynamic(
  () =>
    import("../member/AddPeopleDialog").then(
      (module) => module.AddPeopleDialog,
    ),
  { ssr: false },
);
const InviteDialog = dynamic(
  () => import("../invite/InviteDialog").then((module) => module.InviteDialog),
  { ssr: false },
);
const ClaimDialog = dynamic(
  () => import("../invite/ClaimDialog").then((module) => module.ClaimDialog),
  { ssr: false },
);
const ICONS: Record<MemberAction, IconName> = {
  rename: "edit",
  invite: "qr",
  claim: "you",
  remove: "trash",
};
type Open =
  | { what: "add" | "invite" }
  | {
      what: "rename" | "inviteSpot" | "claim" | "remove" | "settle";
      member: Member;
    };

function Row({
  group,
  member,
  onAction,
}: {
  group: Group;
  member: Member;
  onAction: (action: MemberAction) => void;
}) {
  const t = useT(messages);
  const c = useT(common);
  const { name, owner, account, balance } = member;
  const isMe = member.id === group.me;
  const actions = actionsFor(group, member);
  const notes = [owner && t("owner"), !account && c("noAccount")].filter(
    Boolean,
  );
  return (
    <li className="flex min-h-15 items-center gap-3 py-2">
      <Avatar {...member} />
      {/* Below each other when there is little room. */}
      <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3">
        <p className="min-w-0 flex-[1_1_6rem] font-medium wrap-anywhere">
          {isMe ? t("you", { name }) : name}
          {notes.length > 0 && (
            <span className="block text-meta font-normal text-muted">
              {notes.join(", ")}
            </span>
          )}
        </p>
        {balance === 0 ? (
          <span className="ml-auto text-meta text-muted">{c("settled")}</span>
        ) : (
          <span
            className={`ml-auto flex flex-col-reverse items-end ${balance > 0 ? "text-plus" : ""}`}
          >
            <span className={`text-meta ${balance > 0 ? "" : "text-muted"}`}>
              {t(
                balance > 0
                  ? isMe
                    ? "youGetBack"
                    : "getsBack"
                  : isMe
                    ? "youOwe"
                    : "owes",
              )}
            </span>{" "}
            <Money
              amount={Math.abs(balance)}
              currency={group.currency}
              className="font-medium"
            />
          </span>
        )}
      </div>
      {actions.length > 0 ? (
        <span className="-mr-[min(0.75rem,var(--m))]">
          <Menu
            label={isMe ? t("myActions") : t("actions", { name })}
            items={actions.map((action) => ({
              label: t(action === "invite" ? "inviteSpot" : action),
              icon: ICONS[action],
              danger: action === "remove",
              onSelect: () => onAction(action),
            }))}
          />
        </span>
      ) : (
        <span className="w-8 flex-none" />
      )}
    </li>
  );
}

export function People({ group }: { group: Group }) {
  const t = useT(messages);
  const e = useT(errors);
  const { run, addMember } = useActions();
  const { blocked, guard } = useOnlineOnly();
  const [open, setOpen] = useState<Open | null>(null);
  const { here, left } = sortMembers(group);
  const close = () => setOpen(null);

  const removeAtOnce = async ({ id, name }: Member) => {
    try {
      await run((client) => client.removeMember(group.id, id), group.id);
      showToast({
        text: t("removed", { name }),
        undo: () => void addMember(group.id, { id, name }),
      });
    } catch {
      showToast({ text: e("failed"), tone: "error" });
    }
  };
  const act = (action: MemberAction, member: Member) => {
    if (action === "invite") return setOpen({ what: "inviteSpot", member });
    if (action !== "remove") return setOpen({ what: action, member });
    const removal = removalOf(member);
    if (removal === "undo") return void removeAtOnce(member);
    setOpen({ what: removal === "ask" ? "remove" : "settle", member });
  };

  return (
    <Card
      id="people"
      title={t("people")}
      actions={
        <>
          <Button icon="qr" onClick={() => setOpen({ what: "invite" })}>
            {t("invite")}
          </Button>
          <Button
            icon="plus"
            aria-disabled={blocked}
            onClick={() => guard(() => setOpen({ what: "add" }))}
          >
            {t("add")}
          </Button>
        </>
      }
    >
      <ul className="divide-y">
        {here.map((member) => (
          <Row
            key={member.id}
            group={group}
            member={member}
            onAction={(action) => guard(() => act(action, member))}
          />
        ))}
      </ul>
      {left.length > 0 && (
        <details className="group">
          <summary className="word word-icon w-fit list-none">
            {t("gone", { count: left.length })}
            <span className="group-open:rotate-180">
              <Icon name="down" size={16} />
            </span>
          </summary>
          <ul className="divide-y pb-2">
            {left.map((member) => (
              <li
                key={member.id}
                className="flex min-h-14 items-center gap-3 text-muted"
              >
                <Avatar {...member} />
                {member.name}
              </li>
            ))}
          </ul>
        </details>
      )}
      {open?.what === "add" && (
        <AddPeopleDialog group={group} onClose={close} />
      )}
      {open?.what === "invite" && (
        <InviteDialog group={group} onClose={close} />
      )}
      {open?.what === "inviteSpot" && (
        <InviteDialog group={group} spot={open.member.id} onClose={close} />
      )}
      {open?.what === "rename" && (
        <RenameDialog group={group} member={open.member} onClose={close} />
      )}
      {open?.what === "claim" && (
        <ClaimDialog group={group} member={open.member} onClose={close} />
      )}
      {open?.what === "remove" && (
        <RemoveDialog group={group} member={open.member} onClose={close} />
      )}
      {open?.what === "settle" && (
        <SettleFirstDialog group={group} member={open.member} onClose={close} />
      )}
    </Card>
  );
}
