"use client";

import dynamic from "next/dynamic";
import { useState } from "react";

import { AppLink } from "../../components/AppLink";
import { Avatar } from "../../components/Avatar";
import { BalanceDisplay } from "../../components/BalanceDisplay";
import { BalanceText } from "../../components/BalanceText";
import { Button } from "../../components/Button";
import { Dialog } from "../../components/Dialog";
import { EmptyState } from "../../components/EmptyState";
import { ErrorBlock } from "../../components/ErrorBlock";
import { GroupMark } from "../../components/GroupMark";
import { SkeletonRows } from "../../components/SkeletonRows";
import { useActions, useAppState, useHome } from "../../hooks/data";
import { useT } from "../../hooks/i18n";
import { useOnlineOnly } from "../../hooks/online";
import { useGo } from "../../hooks/screen";
import type { Group } from "../../lib/client";
import { common } from "../../lib/i18n/messages";
import type { Person } from "../../lib/people";
import { showToast } from "../../lib/toast";
import { friendUrl, groupUrl } from "../../lib/urls";
import { GroupChoice } from "./GroupChoice";
import { messages } from "./messages";
import {
  groupsWithout,
  memberFrom,
  personOf,
  type SharedGroup,
  sharedGroups,
  totalsWith,
} from "./shared";

const InviteDialog = dynamic(
  () => import("../invite/InviteDialog").then((module) => module.InviteDialog),
  { ssr: false },
);

function Shared({ group, memberId, amount }: SharedGroup) {
  const t = useT(messages);
  const [payer, payee] =
    amount > 0 ? [memberId, group.me] : [group.me, memberId];
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
      <AppLink
        href={groupUrl({ g: group.id })}
        className="flex min-h-11 min-w-0 flex-[1_1_10rem] items-center gap-3 rounded-control"
      >
        <GroupMark group={group} />
        <span className="min-w-0">
          <span className="block text-row wrap-anywhere">{group.name}</span>
          <BalanceText amount={amount} currency={group.currency} />
        </span>
      </AppLink>
      {amount !== 0 && (
        <AppLink
          href={groupUrl({ g: group.id, settle: true, payer, payee })}
          aria-label={t("settleIn", { group: group.name })}
          className="button min-h-11 px-4"
        >
          {t("settleUp")}
        </AppLink>
      )}
    </li>
  );
}

function Actions({ person, groups }: { person: Person; groups: Group[] }) {
  const t = useT(messages);
  const go = useGo();
  const actions = useActions();
  const { guard, blocked } = useOnlineOnly();
  const profile = useAppState((state) => state.profile);
  const [open, setOpen] = useState<"add" | "invite" | null>(null);
  const { key, name } = person;
  const others = groupsWithout(groups, person);
  const isHidden = profile?.hidden.includes(key) ?? false;
  const [place] = sharedGroups(groups, person);

  const add = (group: Group) => {
    const member = memberFrom(person);
    actions.addMember(group.id, member);
    setOpen(null);
    showToast({
      text: t("added", { name, group: group.name }),
      undo: () =>
        void actions.run(
          (client) => client.removeMember(group.id, member.id),
          group.id,
        ),
    });
  };
  const hide = () => {
    if (!profile) return;
    const hidden = isHidden
      ? profile.hidden.filter((other) => other !== key)
      : [...profile.hidden, key];
    const { undo } = actions.putProfile({ ...profile, hidden });
    if (isHidden) return;
    showToast({ text: t("hidden", { name }), undo: undo ?? undefined });
    void go(friendUrl(), { replace: true });
  };

  return (
    <div className="mt-6 flex flex-col items-stretch gap-3">
      {!person.account && place && (
        <Button
          icon="qr"
          aria-disabled={blocked}
          onClick={() => guard(() => setOpen("invite"))}
        >
          {t("invite", { name })}
        </Button>
      )}
      {others.length > 0 && (
        <Button
          icon="plus"
          aria-disabled={blocked}
          onClick={() => guard(() => setOpen("add"))}
        >
          {t("addToGroup")}
        </Button>
      )}
      {profile && (
        <>
          <Button
            variant="quiet"
            icon={isHidden ? "eye" : "eyeOff"}
            aria-disabled={blocked}
            onClick={() => guard(hide)}
          >
            {t(isHidden ? "show" : "hide")}
          </Button>
          {isHidden && (
            <p className="text-center text-small text-muted-foreground">
              {t("hiddenNow")}
            </p>
          )}
        </>
      )}
      {open === "add" && (
        <Dialog title={t("addTo", { name })} onClose={() => setOpen(null)}>
          <GroupChoice groups={others} onPick={add} />
        </Dialog>
      )}
      {open === "invite" && place && (
        <InviteDialog
          group={place.group}
          spot={place.memberId}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}

/** One person. The frame around it shows the name as its heading. */
export function FriendPanel({ person: key }: { person: string }) {
  const t = useT(messages);
  const c = useT(common);
  const { status, retry } = useHome();
  const byId = useAppState((state) => state.groups);
  const groups = Object.values(byId);
  const person = personOf(groups, key);

  if (!person) {
    if (status === "loading") return <SkeletonRows rows={3} />;
    if (status === "failed") {
      return <ErrorBlock title={c("loadFailed")} onRetry={retry} />;
    }
    return (
      <EmptyState title={t("goneTitle")} body={t("goneBody")}>
        <AppLink href={friendUrl()} className="button">
          {t("all")}
        </AppLink>
      </EmptyState>
    );
  }
  const { name, account } = person;
  const totals = totalsWith(person);
  return (
    <>
      <div className="flex flex-wrap items-center gap-4 py-4">
        <Avatar
          name={name}
          emoji={person.emoji}
          color={person.color}
          size={64}
        />
        <div className="min-w-0 flex-[1_1_10rem]">
          {totals.length > 0 ? (
            <BalanceDisplay totals={totals} size="panel" />
          ) : (
            <p className="text-row">{t("settledWith", { name })}</p>
          )}
        </div>
      </div>
      {!account && (
        <p className="pb-2 text-small text-muted-foreground">
          {t("noAccountLong")}
        </p>
      )}
      <h2 className="mt-4 mb-2 text-label text-muted-foreground">
        {t("shared")}
      </h2>
      <ul className="divide-y rounded-card bg-card px-4 card-lift">
        {sharedGroups(groups, person).map((shared) => (
          <Shared key={shared.memberId} {...shared} />
        ))}
      </ul>
      <Actions person={person} groups={groups} />
    </>
  );
}
