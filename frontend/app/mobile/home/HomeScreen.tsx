"use client";

import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

import { AppLink } from "../../components/AppLink";
import { BalanceText } from "../../components/BalanceText";
import { Button } from "../../components/Button";
import { ErrorBlock } from "../../components/ErrorBlock";
import { GroupMark } from "../../components/GroupMark";
import { Icon } from "../../components/Icon";
import { HomeBones } from "../../components/SkeletonRows";
import { HomeBalance } from "../../features/home/HomeBalance";
import { PasskeyOffer } from "../../features/passkeys/PasskeyOffer";
import { useAppState, useHome } from "../../hooks/data";
import { useT } from "../../hooks/i18n";
import { balanceOf } from "../../lib/balances";
import type { Group } from "../../lib/client";
import { sortGroups } from "../../lib/groupList";
import { common } from "../../lib/i18n/messages";
import { closeOverlay } from "../../lib/navigate";
import { preloadLater } from "../../lib/preload";
import { groupsUrl, groupUrl, routeOf } from "../../lib/urls";
import { loadEditor, loadSheet } from "../loadEditor";
import { messages } from "./messages";

const loadNewGroup = () => import("../../features/newGroup/NewGroupDialog");
const NewGroupDialog = dynamic(
  () => loadNewGroup().then((module) => module.NewGroupDialog),
  { ssr: false },
);

const IDEAS = [
  { word: "trip", emoji: "🏖️" },
  { word: "flat", emoji: "🏠" },
  { word: "dinner", emoji: "🍝" },
  { word: "couple", emoji: "💑" },
] as const;

function GroupRow({ group }: { group: Group }) {
  const t = useT(messages);
  const count = group.members.filter(({ archived }) => !archived).length;
  return (
    <li>
      <AppLink
        href={groupUrl({ g: group.id })}
        className="flex min-h-17 items-center gap-3.5 py-2.5 focus-visible:-outline-offset-3 active:bg-wash"
      >
        <GroupMark group={group} />
        <span className="flex min-w-0 flex-[1_1_8rem] flex-wrap items-center justify-between gap-x-3">
          <span className="min-w-0 flex-[1_1_8rem]">
            <span className="block font-medium wrap-anywhere">
              {group.name}
              {group.unread > 0 && (
                <>
                  {/* Never alone on the next line. */}
                  {"\u00A0"}
                  {/* The payment to confirm has a mark of its own. */}
                  {group.toConfirm === 0 && (
                    <span
                      aria-hidden="true"
                      className="ml-1 inline-block size-2 bg-ink align-middle"
                    />
                  )}
                  <span className="sr-only"> ({t("unread")})</span>
                </>
              )}
            </span>
            <span className="flex items-center gap-1 text-meta text-muted">
              {t("people", { count })}
              {group.pinned && <Icon name="pin" size={16} />}
            </span>
            {group.toConfirm > 0 && (
              <span className="flex items-center gap-1.5 text-meta">
                <span aria-hidden="true" className="size-2 bg-ink" />
                {t("toConfirm", { count: group.toConfirm })}
              </span>
            )}
          </span>
          <span className="ml-auto text-right *:flex *:flex-col-reverse *:items-end">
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
    <ul className="divide-y">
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
    <div className="pt-6">
      <h2 className="text-title">{t("whatShared")}</h2>
      <p className="mt-1.5 text-muted">{t("whatSharedBody")}</p>
      <ul className="mt-3 divide-y">
        {[...IDEAS, null].map((idea) => {
          const name = t(idea?.word ?? "ownGroup");
          return (
            <li key={name}>
              <button
                type="button"
                onClick={() => onPick(idea && { name, emoji: idea.emoji })}
                className="flex min-h-15 w-full items-center gap-3 text-left font-medium active:bg-wash"
              >
                <span
                  aria-hidden="true"
                  className="grid w-[1.625rem] place-items-center text-[1.625rem] leading-none"
                >
                  {idea?.emoji ?? <Icon name="plus" size={24} />}
                </span>
                {name}
                <span className="ml-auto">
                  <Icon name="forward" size={16} />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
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
  const router = useRouter();
  // The plus leads into a group, and there to the number pad.
  useEffect(
    () =>
      preloadLater(
        [
          loadNewGroup,
          loadEditor,
          async () => router.prefetch(routeOf(groupUrl({ g: "" }))),
        ],
        [loadSheet],
        1000,
      ),
    [router],
  );

  const close = () => {
    setPreset(undefined);
    if (isAsked) void closeOverlay(groupsUrl());
  };
  const content = () => {
    if (groups.length === 0) {
      if (status === "loading") return <HomeBones />;
      return status === "failed" ? (
        <ErrorBlock title={c("loadFailed")} onRetry={retry} />
      ) : (
        <Start onPick={setPreset} />
      );
    }
    return (
      <>
        <HomeBalance groups={groups} />
        {!isAsked && <PasskeyOffer groups={groups} />}
        <div className="mt-6 mb-1 flex min-h-11 flex-wrap items-center justify-between gap-x-3">
          <h2 className="text-head">{t("groups")}</h2>
          <Button
            icon="plus"
            onClick={() => setPreset(null)}
            className="ml-auto"
          >
            {t("newGroup")}
          </Button>
        </div>
        {active.length > 0 && <Rows groups={active} />}
        {archived.length > 0 && (
          <details className="group/archive mt-5">
            <summary className="word word-icon w-fit list-none">
              {t("archived", { count: archived.length })}
              <span className="group-open/archive:rotate-180">
                <Icon name="down" size={16} />
              </span>
            </summary>
            <Rows groups={archived} />
          </details>
        )}
      </>
    );
  };
  return (
    <div>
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
