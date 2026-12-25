"use client";

import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { useState } from "react";

import { AppLink } from "../components/AppLink";
import { AvatarStack } from "../components/AvatarStack";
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
import { CARD, SMALL_BUTTON } from "./looks";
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

function GroupCard({ group }: { group: Group }) {
  const t = useT(messages);
  const c = useT(common);
  const people = group.members.filter(({ archived }) => !archived);
  return (
    <li className="contents">
      <AppLink
        href={groupUrl({ g: group.id })}
        className={`flex min-h-36 flex-col gap-3 p-4 pressable hover:bg-muted ${CARD}`}
      >
        <span className="flex items-center gap-3">
          <GroupMark group={group} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-row">{group.name}</span>
            <span className="block text-small text-muted-foreground">
              {t("people", { count: people.length })}
            </span>
          </span>
          {group.unread > 0 && (
            <span className="size-2.5 flex-none rounded-full bg-foreground">
              <span className="sr-only">{c("new")}</span>
            </span>
          )}
          {group.pinned && (
            <span className="text-muted-foreground">
              <Icon name="pin" size={16} />
            </span>
          )}
        </span>
        <span className="mt-auto flex items-center justify-between gap-3">
          <BalanceText
            amount={balanceOf(group, group.me)}
            currency={group.currency}
          />
          <AvatarStack members={people} max={3} />
        </span>
        {group.toConfirm > 0 && (
          <span className="flex items-center gap-1.5 text-small font-semibold">
            <Icon name="check" size={16} />
            {t("toConfirm", { count: group.toConfirm })}
          </span>
        )}
      </AppLink>
    </li>
  );
}

interface Preset {
  name: string;
  emoji: string;
}

const GRID =
  "grid grid-cols-[repeat(auto-fill,minmax(min(17rem,100%),1fr))] gap-4";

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
    <section className="mx-auto max-w-2xl py-12">
      <h2 className="mb-2 text-center text-title-lg">{t("firstTitle")}</h2>
      <p className="mb-8 text-center text-body text-muted-foreground">
        {t("firstBody")}
      </p>
      <ul className="grid grid-cols-2 gap-4 @min-[40rem]/main:grid-cols-4">
        {ideas.map((idea) => (
          <li key={idea.emoji} className="contents">
            <button
              type="button"
              onClick={() => onPick(idea)}
              className={`flex min-h-32 flex-col items-center justify-center gap-3 pressable hover:bg-muted ${CARD}`}
            >
              <span aria-hidden="true" className="text-[2.5rem] leading-none">
                {idea.emoji}
              </span>
              <span className="text-row">{idea.name}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-6 flex justify-center">
        <Button variant="quiet" icon="plus" onClick={() => onPick(null)}>
          {t("otherGroup")}
        </Button>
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
          <div className={`mt-8 px-4 ${CARD}`}>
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
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-title">{t("groups")}</h2>
          <Button
            icon="plus"
            className={SMALL_BUTTON}
            onClick={() => setCreating({ preset: null })}
          >
            {t("newGroup")}
          </Button>
        </div>
        <ul className={GRID}>
          {active.map((group) => (
            <GroupCard key={group.id} group={group} />
          ))}
        </ul>
      </section>
      {archived.length > 0 && (
        <details className="group mt-8">
          <summary className="flex min-h-11 w-fit list-none items-center gap-2 rounded-control text-row">
            {t("archived", { count: archived.length })}
            <span className="group-open:rotate-180">
              <Icon name="down" size={16} />
            </span>
          </summary>
          <ul className={`mt-2 ${GRID}`}>
            {archived.map((group) => (
              <GroupCard key={group.id} group={group} />
            ))}
          </ul>
        </details>
      )}
      {dialog}
    </Desk>
  );
}
