"use client";

import dynamic from "next/dynamic";
import { useState } from "react";

import { AppLink } from "../../components/AppLink";
import { BalanceDisplay } from "../../components/BalanceDisplay";
import { BalanceText } from "../../components/BalanceText";
import { Button } from "../../components/Button";
import { Dialog } from "../../components/Dialog";
import { Divide } from "../../components/Divide";
import { EmptyState } from "../../components/EmptyState";
import { ErrorBlock } from "../../components/ErrorBlock";
import { GroupMark } from "../../components/GroupMark";
import { SkeletonRows } from "../../components/SkeletonRows";
import { useActions, useAppState, useHome } from "../../hooks/data";
import { useT } from "../../hooks/i18n";
import { useOnlineOnly } from "../../hooks/online";
import { useGo } from "../../hooks/screen";
import type { Group } from "../../lib/client";
import { errors } from "../../lib/i18n/errors";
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

function settleUrl({ group, memberId, amount }: SharedGroup): string {
  const [payer, payee] =
    amount > 0 ? [memberId, group.me] : [group.me, memberId];
  return groupUrl({ g: group.id, settle: true, payer, payee });
}

function Shared({
  place,
  isNext,
}: {
  place: SharedGroup;
  /** The slab above leads there. */
  isNext: boolean;
}) {
  const t = useT(messages);
  const { group, amount } = place;
  const canSettle = amount !== 0 && !isNext;
  const balance = <BalanceText amount={amount} currency={group.currency} />;
  return (
    <li className="flex flex-wrap items-center gap-x-3 py-2.5">
      <AppLink
        href={groupUrl({ g: group.id })}
        className="flex min-h-12 min-w-0 flex-[1_1_10rem] flex-wrap items-center gap-x-3"
      >
        <GroupMark group={group} />
        <span className="min-w-0 flex-[1_1_7rem]">
          <span className="block font-medium wrap-anywhere">{group.name}</span>
          {canSettle && balance}
        </span>
        {!canSettle && (
          <span className="ml-auto text-right *:flex *:flex-col-reverse *:items-end">
            {balance}
          </span>
        )}
      </AppLink>
      {canSettle && (
        <AppLink
          href={settleUrl(place)}
          aria-label={t("settleIn", { group: group.name })}
          className="word word-main"
        >
          {t("settleUp")}
        </AppLink>
      )}
    </li>
  );
}

function Actions({ person, groups }: { person: Person; groups: Group[] }) {
  const t = useT(messages);
  const e = useT(errors);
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
        void actions
          .run((client) => client.removeMember(group.id, member.id), group.id)
          .catch(() => showToast({ text: e("failed"), tone: "error" })),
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
    <div className="mt-6 flex flex-wrap items-center gap-x-6">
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
            icon={isHidden ? "eye" : "eyeOff"}
            aria-disabled={blocked}
            onClick={() => guard(hide)}
          >
            {t(isHidden ? "show" : "hide")}
          </Button>
          {isHidden && <p className="text-meta text-muted">{t("hiddenNow")}</p>}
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

/** One person. The frame around it shows the face, and the name as its heading. */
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
        <AppLink href={friendUrl()} className="word word-main">
          {t("all")}
        </AppLink>
      </EmptyState>
    );
  }
  const { name, account } = person;
  const totals = totalsWith(person);
  const shared = sharedGroups(groups, person);
  const open = shared.filter(({ amount }) => amount !== 0);
  /** With one debt there is one way to settle it, so that is the slab. */
  const next = open.length === 1 && open[0]!.amount < 0 ? open[0] : undefined;
  return (
    <>
      {totals.length > 0 ? (
        <BalanceDisplay
          totals={totals}
          max={5}
          step={
            next && {
              text: t("settleIn", { group: next.group.name }),
              href: settleUrl(next),
            }
          }
        />
      ) : (
        <p className="flex items-center gap-3 py-4 text-head">
          <Divide />
          {t("settledWith", { name })}
        </p>
      )}
      {!account && (
        <p className="pt-2 text-meta text-muted">{t("noAccountLong")}</p>
      )}
      <h2 className="mt-6 mb-1 text-head">{t("shared")}</h2>
      <ul className="divide-y">
        {shared.map((place) => (
          <Shared key={place.memberId} place={place} isNext={place === next} />
        ))}
      </ul>
      <Actions person={person} groups={groups} />
    </>
  );
}
