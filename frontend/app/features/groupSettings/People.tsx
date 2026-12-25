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
    <li className="flex min-h-16 items-center gap-3 py-2">
      <Avatar {...member} />
      {/* Below each other on narrow phones. */}
      <div className="min-w-0 flex-1 items-center justify-between gap-3 min-[22.5rem]:flex">
        <p className="min-w-0 text-body font-medium wrap-anywhere">
          {isMe ? t("you", { name }) : name}
          {notes.length > 0 && (
            <span className="block text-small font-normal text-muted-foreground">
              {notes.join(", ")}
            </span>
          )}
        </p>
        {balance === 0 ? (
          <span className="text-small text-muted-foreground">
            {c("settled")}
          </span>
        ) : (
          <span
            className={`flex-none min-[22.5rem]:text-right ${balance > 0 ? "text-positive" : "text-negative"}`}
          >
            <span className="text-small min-[22.5rem]:block">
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
              className="text-row"
            />
          </span>
        )}
      </div>
      {actions.length > 0 ? (
        <Menu
          label={isMe ? t("myActions") : t("actions", { name })}
          items={actions.map((action) => ({
            label: t(action === "invite" ? "inviteSpot" : action),
            icon: ICONS[action],
            danger: action === "remove",
            onSelect: () => onAction(action),
          }))}
        />
      ) : (
        <span className="w-11 flex-none" />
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
    <Card id="people" title={t("people")}>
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
        <details className="group border-t">
          <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 rounded-control text-small text-muted-foreground">
            <span className="group-open:rotate-90">
              <Icon name="forward" size={16} />
            </span>
            {t("gone", { count: left.length })}
          </summary>
          <ul className="divide-y pb-2">
            {left.map((member) => (
              <li
                key={member.id}
                className="flex min-h-14 items-center gap-3 text-body text-muted-foreground"
              >
                <Avatar {...member} />
                {member.name}
              </li>
            ))}
          </ul>
        </details>
      )}
      <div className="mt-3 grid grid-cols-1 gap-3 min-[24rem]:grid-cols-2">
        <Button
          icon="plus"
          className="flex-wrap px-3"
          aria-disabled={blocked}
          onClick={() => guard(() => setOpen({ what: "add" }))}
        >
          {t("add")}
        </Button>
        <Button
          icon="qr"
          className="flex-wrap px-3"
          onClick={() => setOpen({ what: "invite" })}
        >
          {t("invite")}
        </Button>
      </div>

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
