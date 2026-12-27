"use client";

import { useSearchParams } from "next/navigation";
import { type ReactNode, useState } from "react";

import { AppLink } from "../components/AppLink";
import { FaceRow } from "../components/Avatar";
import { BalanceText } from "../components/BalanceText";
import { Button } from "../components/Button";
import { ErrorBlock } from "../components/ErrorBlock";
import { GroupMark } from "../components/GroupMark";
import { Icon } from "../components/Icon";
import { PageBar } from "../components/PageBar";
import { SkeletonRows, SlabBone } from "../components/SkeletonRows";
import { HomeBalance } from "../features/home/HomeBalance";
import { PasskeyOffer } from "../features/passkeys/PasskeyOffer";
import { nextPayments } from "../features/home/payments";
import { useAppState, useHome } from "../hooks/data";
import { useT } from "../hooks/i18n";
import { balanceOf } from "../lib/balances";
import type { Group } from "../lib/client";
import { sortGroups } from "../lib/groupList";
import { common } from "../lib/i18n/messages";
import { closeOverlay } from "../lib/navigate";
import { groupsUrl, groupUrl } from "../lib/urls";
import { ActivityFeed } from "./ActivityFeed";
import { Desk, Lead } from "./Desk";
import { messages } from "./messages";
import { QUIET_ROW, SMALL_ICON } from "./looks";
import { onDemand } from "./onDemand";
import { loadGroupActions, loadNewGroup, loadSettleNext } from "./preload";

const SettleNext = onDemand(
  () => loadSettleNext().then((module) => module.SettleNext),
  // As high as the list, or it would grow while somebody looks.
  ({ next }) => (
    <div style={{ height: `${2.0625 + next.length * 4.0625}rem` }} />
  ),
);
const GroupActions = onDemand(
  () => loadGroupActions().then((module) => module.GroupActions),
  // The room for both, or with a finger the amounts would jump.
  () => (
    <>
      <span className={SMALL_ICON} />
      <span className={SMALL_ICON} />
    </>
  ),
);
const NewGroupDialog = onDemand(() =>
  loadNewGroup().then((module) => module.NewGroupDialog),
);

function GroupRow({ group }: { group: Group }) {
  const t = useT(messages);
  const c = useT(common);
  const people = group.members.filter(({ archived }) => !archived);
  const mark = (
    <span
      aria-hidden="true"
      className="inline-block size-2 bg-ink align-middle"
    />
  );
  return (
    <li>
      <div className="group/row bleed relative flex items-center hover:bg-wash focus-within:bg-wash">
        <AppLink
          href={groupUrl({ g: group.id })}
          className="flex min-h-15 min-w-0 flex-1 items-center gap-3.5 px-(--m) py-2 focus-visible:-outline-offset-3 @min-[44rem]/main:grid @min-[44rem]/main:grid-cols-[2.25rem_minmax(0,1fr)_7.5rem_13rem] compact:min-h-13 compact:py-1"
        >
          <GroupMark group={group} size={36} />
          <span className="min-w-0 flex-1">
            <span className="row-name flex items-center gap-2">
              <span className="truncate font-medium">{group.name}</span>
              {group.unread > 0 && (
                <>
                  {/* The payment to confirm has a mark of its own. */}
                  {group.toConfirm === 0 && mark}
                  <span className="sr-only">{c("new")}</span>
                </>
              )}
              {group.pinned && (
                <span className="flex-none text-muted">
                  <Icon name="pin" size={16} />
                </span>
              )}
            </span>
            <span className="block text-meta text-muted">
              {t("people", { count: people.length })}
              {group.toConfirm > 0 && (
                <>
                  {" · "}
                  <span className="font-medium text-ink">
                    <span className="mr-1.5 ml-0.5">{mark}</span>
                    {t("toConfirm", { count: group.toConfirm })}
                  </span>
                </>
              )}
            </span>
          </span>
          <span className="hidden @min-[44rem]/main:block">
            <FaceRow members={people} max={people.length > 4 ? 3 : 4} />
          </span>
          <span className="min-w-32 text-right *:flex *:flex-col-reverse *:items-end">
            <BalanceText
              amount={balanceOf(group, group.me)}
              currency={group.currency}
            />
          </span>
        </AppLink>
        {/* For the mouse they lie beside the amount, in its column, which ends at the margin. */}
        <span className={`flex row-tools ${QUIET_ROW}`}>
          <GroupActions group={group} />
        </span>
      </div>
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
    { emoji: "🍝", name: t("dinner") },
    { emoji: "💑", name: t("couple") },
  ];
  const row = (mark: ReactNode, name: string, preset: Preset | null) => (
    <li key={name} className="flex">
      <button
        type="button"
        onClick={() => onPick(preset)}
        className="bleed flex min-h-15 flex-1 items-center gap-3 px-(--m) text-left hover:bg-wash focus-visible:-outline-offset-3"
      >
        <span
          aria-hidden="true"
          className="grid w-7 place-items-center text-[1.625rem] leading-none"
        >
          {mark}
        </span>
        <span className="flex-1 font-medium">{name}</span>
        <Icon name="forward" />
      </button>
    </li>
  );
  return (
    <section className="max-w-2xl pt-3 pb-8">
      <h2 className="mb-2 text-title">{t("firstTitle")}</h2>
      <p className="mb-6 text-muted">{t("firstBody")}</p>
      <ul className="divide-y">
        {ideas.map((idea) => row(idea.emoji, idea.name, idea))}
        {row(<Icon name="plus" size={24} />, t("otherGroup"), null)}
      </ul>
    </section>
  );
}

export function GroupsDesk() {
  const t = useT(messages);
  const c = useT(common);
  const { status, retry } = useHome();
  const groups = Object.values(useAppState((state) => state.groups));
  const { active, archived } = sortGroups(groups);
  const next = nextPayments(active);
  // A single payment in one direction is a step of its own already.
  const several = next.filter(
    ({ iPay }) => next.filter((other) => other.iPay === iPay).length > 1,
  );
  const asked = useSearchParams().get("create") === "1";
  const [creating, setCreating] = useState<{ preset: Preset | null } | null>(
    null,
  );
  const dialog = (creating || asked) && (
    <NewGroupDialog
      preset={creating?.preset ?? undefined}
      onClose={() => {
        setCreating(null);
        if (asked) void closeOverlay(groupsUrl());
      }}
    />
  );

  if (groups.length === 0 && status === "ready") {
    return (
      <Desk>
        <h1 className="sr-only">{t("groups")}</h1>
        <FirstGroup onPick={(preset) => setCreating({ preset })} />
        {dialog}
      </Desk>
    );
  }
  if (groups.length === 0) {
    const isLoading = status === "loading";
    return (
      <Desk
        side={
          isLoading && (
            <div aria-hidden="true" className="px-(--m)">
              <SlabBone height="h-44" />
            </div>
          )
        }
      >
        <PageBar title={t("groups")} />
        {isLoading ? (
          <div className="mt-2">
            <SkeletonRows rows={4} />
          </div>
        ) : (
          <ErrorBlock title={c("loadFailed")} onRetry={retry} />
        )}
        {dialog}
      </Desk>
    );
  }
  return (
    <Desk
      side={
        <div className="sticky top-0 max-h-dvh overflow-y-auto pb-12">
          <Lead>
            <HomeBalance groups={groups} />
            {several.length > 0 && (
              <div className="pt-6">
                <SettleNext next={several} />
              </div>
            )}
          </Lead>
        </div>
      }
    >
      <div className="max-w-5xl [--m:var(--gutter)]">
        <PageBar
          title={t("groups")}
          actions={
            <Button
              icon="plus"
              className="px-3"
              onClick={() => setCreating({ preset: null })}
            >
              {t("newGroup")}
            </Button>
          }
        />
        {!asked && <PasskeyOffer groups={groups} />}
        <ul className="mt-2 divide-y">
          {active.map((group) => (
            <GroupRow key={group.id} group={group} />
          ))}
        </ul>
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
        <section aria-labelledby="latest" className="mt-12">
          <h2 id="latest" className="mb-2 text-head">
            {t("latest")}
          </h2>
          <ActivityFeed limit={10} heading="h3" />
        </section>
      </div>
      {dialog}
    </Desk>
  );
}
