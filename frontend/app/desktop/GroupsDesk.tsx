"use client";

import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { useState } from "react";

import { AppLink } from "../components/AppLink";
import { FaceRow } from "../components/Avatar";
import { BalanceDisplay } from "../components/BalanceDisplay";
import { BalanceText } from "../components/BalanceText";
import { Button } from "../components/Button";
import { ErrorBlock } from "../components/ErrorBlock";
import { GroupMark } from "../components/GroupMark";
import { Icon } from "../components/Icon";
import { SkeletonRows } from "../components/SkeletonRows";
import { nextPayments } from "../features/home/payments";
import { useAppState, useHome } from "../hooks/data";
import { useT } from "../hooks/i18n";
import { useGo } from "../hooks/screen";
import { balanceOf } from "../lib/balances";
import type { Group } from "../lib/client";
import { sortGroups } from "../lib/groupList";
import { common } from "../lib/i18n/messages";
import { groupsUrl, groupUrl } from "../lib/urls";
import { Desk, Panel } from "./Desk";
import { messages } from "./messages";
import { sumTotals } from "../lib/balances";
import { onDemand } from "./onDemand";
import { loadActivity, loadNewGroup, loadSettleNext } from "./preload";

const SettleNext = onDemand(
  () => loadSettleNext().then((module) => module.SettleNext),
  // As high as the list, or the groups below would jump.
  ({ groups }) => {
    const { length } = nextPayments(groups);
    return (
      length > 0 && <div style={{ height: `${2.0625 + length * 4.0625}rem` }} />
    );
  },
);
const ActivityFeed = dynamic(
  () => loadActivity().then((module) => module.ActivityFeed),
  { ssr: false, loading: () => <SkeletonRows rows={5} /> },
);
const NewGroupDialog = onDemand(() =>
  loadNewGroup().then((module) => module.NewGroupDialog),
);

function GroupRow({ group }: { group: Group }) {
  const t = useT(messages);
  const c = useT(common);
  const people = group.members.filter(({ archived }) => !archived);
  const under = [
    t("people", { count: people.length }),
    group.toConfirm > 0 && t("toConfirm", { count: group.toConfirm }),
  ].filter(Boolean);
  return (
    <li>
      <AppLink
        href={groupUrl({ g: group.id })}
        className="flex min-h-15 items-center gap-3.5 py-2 hover:bg-wash focus-visible:-outline-offset-3"
      >
        <GroupMark group={group} size={36} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">
            {group.name}
            {group.unread > 0 && (
              <span className="ml-2 inline-block size-2 bg-ink align-middle">
                <span className="sr-only">{c("new")}</span>
              </span>
            )}
          </span>
          <span className="block text-meta text-muted">
            {under.join(" · ")}
          </span>
        </span>
        {group.pinned && (
          <span className="text-muted">
            <Icon name="pin" size={16} />
          </span>
        )}
        <span className="hidden @min-[44rem]/main:block">
          <FaceRow members={people} max={4} />
        </span>
        <span className="min-w-32 text-right">
          <BalanceText
            amount={balanceOf(group, group.me)}
            currency={group.currency}
          />
        </span>
      </AppLink>
    </li>
  );
}

interface Preset {
  name: string;
  emoji: string;
}

/** The first group starts with what it is about. */
function FirstGroup({ onPick }: { onPick: (preset: Preset | null) => void }) {
  const t = useT(messages);
  const ideas = [
    { emoji: "🏖️", name: t("trip") },
    { emoji: "🏠", name: t("home") },
    { emoji: "🍽️", name: t("dinner") },
    { emoji: "💑", name: t("couple") },
  ];
  return (
    <section className="max-w-2xl py-8">
      <h2 className="mb-2 text-title">{t("firstTitle")}</h2>
      <p className="mb-6 text-muted">{t("firstBody")}</p>
      <ul className="divide-y border-y">
        {ideas.map((idea) => (
          <li key={idea.emoji}>
            <button
              type="button"
              onClick={() => onPick(idea)}
              className="flex min-h-15 w-full items-center gap-4 text-left hover:bg-wash"
            >
              <span aria-hidden="true" className="text-[1.625rem] leading-none">
                {idea.emoji}
              </span>
              <span className="flex-1 font-medium">{idea.name}</span>
              <Icon name="forward" size={16} />
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-3">
        <Button onClick={() => onPick(null)}>{t("otherGroup")}</Button>
      </div>
    </section>
  );
}

export function GroupsDesk() {
  const t = useT(messages);
  const c = useT(common);
  const go = useGo();
  const { status, retry } = useHome();
  const groups = Object.values(useAppState((state) => state.groups));
  const { active, archived } = sortGroups(groups);
  const asked = useSearchParams().get("create") === "1";
  const [creating, setCreating] = useState<{ preset: Preset | null } | null>(
    null,
  );
  const dialog = (creating || asked) && (
    <NewGroupDialog
      preset={creating?.preset ?? undefined}
      onClose={() => {
        setCreating(null);
        if (asked) void go(groupsUrl(), { replace: true });
      }}
    />
  );

  if (groups.length === 0) {
    return (
      <Desk>
        <h1 className="sr-only">{t("groups")}</h1>
        {status === "ready" ? (
          <FirstGroup onPick={(preset) => setCreating({ preset })} />
        ) : status === "failed" ? (
          <ErrorBlock title={c("loadFailed")} onRetry={retry} />
        ) : (
          <div className="mt-8">
            <SkeletonRows rows={4} />
          </div>
        )}
        {dialog}
      </Desk>
    );
  }
  return (
    <Desk
      side={
        <Panel title={t("latest")}>
          <ActivityFeed limit={10} />
        </Panel>
      }
    >
      <h1 className="sr-only">{t("groups")}</h1>
      <div className="grid items-start gap-x-10 gap-y-8 pt-4 @min-[48rem]/main:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
        <BalanceDisplay totals={sumTotals(groups)} />
        <SettleNext groups={active} />
      </div>
      <section className="mt-10">
        <div className="flex items-center justify-between border-b">
          <h2 className="text-head">{t("groups")}</h2>
          <Button icon="plus" onClick={() => setCreating({ preset: null })}>
            {t("newGroup")}
          </Button>
        </div>
        <ul className="divide-y">
          {active.map((group) => (
            <GroupRow key={group.id} group={group} />
          ))}
        </ul>
      </section>
      {archived.length > 0 && (
        <details className="group mt-8">
          <summary className="word word-icon w-fit list-none">
            {t("archived", { count: archived.length })}
            <span className="group-open:rotate-180">
              <Icon name="down" size={16} />
            </span>
          </summary>
          <ul className="divide-y">
            {archived.map((group) => (
              <GroupRow key={group.id} group={group} />
            ))}
          </ul>
        </details>
      )}
      {dialog}
    </Desk>
  );
}
