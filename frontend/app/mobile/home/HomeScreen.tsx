"use client";

import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

import { AppLink } from "../../components/AppLink";
import { BalanceDisplay } from "../../components/BalanceDisplay";
import { BalanceText } from "../../components/BalanceText";
import { Button } from "../../components/Button";
import { EmptyState } from "../../components/EmptyState";
import { ErrorBlock } from "../../components/ErrorBlock";
import { GroupMark } from "../../components/GroupMark";
import { Icon } from "../../components/Icon";
import { SkeletonRows } from "../../components/SkeletonRows";
import { useAppState, useHome } from "../../hooks/data";
import { useT } from "../../hooks/i18n";
import { balanceOf, sumTotals } from "../../lib/balances";
import type { Group } from "../../lib/client";
import { sortGroups } from "../../lib/groupList";
import { common } from "../../lib/i18n/messages";
import { closeOverlay } from "../../lib/navigate";
import { preloadLater } from "../../lib/preload";
import { groupsUrl, groupUrl } from "../../lib/urls";
import { messages } from "./messages";

const loadNewGroup = () => import("../../features/newGroup/NewGroupDialog");
const NewGroupDialog = dynamic(
  () => loadNewGroup().then((module) => module.NewGroupDialog),
  { ssr: false },
);

const IDEAS = [
  { word: "trip", emoji: "🏖️" },
  { word: "flat", emoji: "🏠" },
  { word: "dinner", emoji: "🍽️" },
  { word: "couple", emoji: "💑" },
] as const;

function GroupRow({ group }: { group: Group }) {
  const t = useT(messages);
  const count = group.members.filter(({ archived }) => !archived).length;
  return (
    <li>
      <AppLink
        href={groupUrl({ g: group.id })}
        className="flex min-h-18 flex-wrap items-center gap-3 px-4 py-3 focus-visible:-outline-offset-2 active:bg-muted"
      >
        <GroupMark group={group} />
        <span className="flex min-w-0 flex-[1_1_8rem] flex-wrap items-center justify-between gap-x-3">
          <span className="min-w-0 flex-[1_1_8rem]">
            <span className="block text-body font-semibold wrap-anywhere">
              {group.name}
              {group.unread > 0 && (
                <>
                  <span
                    aria-hidden="true"
                    className="ml-2 inline-block size-2 rounded-full bg-negative align-middle"
                  />
                  <span className="sr-only"> ({t("unread")})</span>
                </>
              )}
            </span>
            <span className="flex items-center gap-1 text-small text-muted-foreground">
              {t("people", { count })}
              {group.pinned && <Icon name="pin" size={16} />}
            </span>
            {group.toConfirm > 0 && (
              <span className="flex items-center gap-1 text-small font-medium">
                <Icon name="clock" size={16} />
                {t("toConfirm", { count: group.toConfirm })}
              </span>
            )}
          </span>
          <span className="ml-auto text-right *:flex *:flex-col *:items-end">
            <BalanceText
              amount={balanceOf(group, group.me)}
              currency={group.currency}
            />
          </span>
        </span>
      </AppLink>
    </li>
  );
}

function Rows({ groups }: { groups: Group[] }) {
  return (
    <ul className="divide-y overflow-hidden rounded-card bg-card card-lift">
      {groups.map((group) => (
        <GroupRow key={group.id} group={group} />
      ))}
    </ul>
  );
}

type Preset = { name: string; emoji: string };

function Start({ onPick }: { onPick: (preset: Preset | null) => void }) {
  const t = useT(messages);
  return (
    <EmptyState title={t("whatShared")} body={t("whatSharedBody")}>
      <div className="grid w-full grid-cols-2 gap-3">
        {IDEAS.map(({ word, emoji }) => (
          <button
            key={word}
            type="button"
            onClick={() => onPick({ name: t(word), emoji })}
            className="pressable flex min-h-24 flex-col items-center justify-center gap-1.5 rounded-card bg-card text-row card-lift"
          >
            <span aria-hidden="true" className="text-[2rem] leading-none">
              {emoji}
            </span>
            {t(word)}
          </button>
        ))}
      </div>
      <Button icon="plus" full onClick={() => onPick(null)}>
        {t("ownGroup")}
      </Button>
    </EmptyState>
  );
}

/** All my groups, and what they come to together. */
export function HomeScreen() {
  const t = useT(messages);
  const c = useT(common);
  const { status, retry } = useHome();
  const groups = Object.values(useAppState((state) => state.groups));
  const isAsked = useSearchParams().get("create") === "1";
  /** Undefined: the dialog is closed. */
  const [preset, setPreset] = useState<Preset | null | undefined>();
  const { active, archived } = sortGroups(groups);
  useEffect(() => preloadLater([loadNewGroup], [], 1000), []);

  const close = () => {
    setPreset(undefined);
    if (isAsked) void closeOverlay(groupsUrl());
  };
  const content = () => {
    if (groups.length === 0) {
      if (status === "loading") return <SkeletonRows rows={5} />;
      return status === "failed" ? (
        <ErrorBlock title={c("loadFailed")} onRetry={retry} />
      ) : (
        <Start onPick={setPreset} />
      );
    }
    return (
      <>
        <BalanceDisplay totals={sumTotals(groups)} />
        <div className="mt-6 mb-1 flex min-h-11 flex-wrap items-center justify-between gap-x-3">
          <h2 className="text-label text-muted-foreground">{t("groups")}</h2>
          <Button
            variant="quiet"
            icon="plus"
            onClick={() => setPreset(null)}
            className="-mr-3 ml-auto"
          >
            {t("newGroup")}
          </Button>
        </div>
        {active.length > 0 && <Rows groups={active} />}
        {archived.length > 0 && (
          <details className="group/archive mt-5">
            <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-1.5 rounded-control text-small font-semibold">
              {t("archived", { count: archived.length })}
              <span className="group-open/archive:rotate-180">
                <Icon name="down" size={16} />
              </span>
            </summary>
            <div className="mt-2">
              <Rows groups={archived} />
            </div>
          </details>
        )}
      </>
    );
  };
  return (
    <div className="pt-4">
      <h1 tabIndex={-1} className="sr-only">
        {t("home")}
      </h1>
      {content()}
      {(isAsked || preset !== undefined) && (
        <NewGroupDialog preset={preset ?? undefined} onClose={close} />
      )}
    </div>
  );
}
