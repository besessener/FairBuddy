"use client";

import dynamic from "next/dynamic";
import {
  type ReactNode,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { AppLink } from "../components/AppLink";
import { FaceRow } from "../components/Avatar";
import { Boundary } from "../components/Boundary";
import { EmptyState } from "../components/EmptyState";
import { ErrorBlock } from "../components/ErrorBlock";
import { GroupMark } from "../components/GroupMark";
import { Icon } from "../components/Icon";
import { SkeletonRows } from "../components/SkeletonRows";
import { useGroup } from "../hooks/data";
import { useMedia } from "../hooks/media";
import { useT } from "../hooks/i18n";
import { useOnlineOnly } from "../hooks/online";
import { useGroupUrl } from "../hooks/screen";
import type { Entry, EntryId, Group, GroupId } from "../lib/client";
import { common, views } from "../lib/i18n/messages";
import { getSaved } from "../lib/forms/saved";
import { closeOverlay, moveOverlay, openOverlay } from "../lib/navigate";
import {
  type GroupUrl,
  type GroupViewName,
  groupsUrl,
  groupUrl,
  withoutOverlay,
} from "../lib/urls";
import { Desk } from "./Desk";
import { focusedRow, leavePanel } from "./focus";
import { LedgerView } from "./LedgerView";
import { messages } from "./messages";
import { onDemand } from "./onDemand";
import { PrintView } from "./PrintView";
import { BalancesPanel, Side, WIDE } from "./Side";
import { NOTHING, type Selection, visible } from "./selection";
import { useCommands } from "./useCommands";
import { filtersOf } from "../lib/filters";
import {
  loadActivity,
  loadInsights,
  loadInvite,
  loadRecurring,
  loadSettings,
  loadSettle,
} from "./preload";

const small = () => <SkeletonRows rows={5} />;
const InsightsPanel = dynamic(
  () => loadInsights().then((module) => module.InsightsPanel),
  { ssr: false, loading: small },
);
const RecurringPanel = dynamic(
  () => loadRecurring().then((module) => module.RecurringPanel),
  { ssr: false, loading: small },
);
const ActivityFeed = dynamic(
  () => loadActivity().then((module) => module.ActivityFeed),
  { ssr: false, loading: small },
);
const GroupSettings = dynamic(
  () => loadSettings().then((module) => module.GroupSettings),
  { ssr: false, loading: small },
);
const InviteDialog = onDemand(() =>
  loadInvite().then((module) => module.InviteDialog),
);
const SettleDialog = onDemand(() =>
  loadSettle().then((module) => module.SettleDialog),
);

const VIEWS = [
  "expenses",
  "insights",
  "recurring",
  "activity",
  "settings",
] as const satisfies GroupViewName[];
/** Balances are the inspector here, so that address shows the ledger. */
const mainView = ({ view }: GroupUrl): GroupViewName =>
  !view || view === "balances" ? "expenses" : view;

/** Beside a long name there may be room for the icons only. */
const LABEL = "@max-[30rem]/main:sr-only";

function Title({
  group,
  url,
  hasBalances,
}: {
  group: Group;
  url: GroupUrl;
  /** The column beside it says what is open, and how to settle it. */
  hasBalances: boolean;
}) {
  const t = useT(messages);
  const { guard } = useOnlineOnly();
  const [inviting, setInviting] = useState(false);
  const invite = () => guard(() => setInviting(true));
  const people = group.members.filter(({ archived }) => !archived);
  const count = t("people", { count: people.length });
  const settle = groupUrl({ ...withoutOverlay(url), settle: true });
  const isAlone = group.members.length < 2;
  useCommands({
    settle: isAlone ? undefined : () => openOverlay(settle),
    invite,
  });
  return (
    // Together with the tabs as high as the slab beside them.
    <div className="flex min-h-16 items-center gap-3 pb-1">
      <GroupMark group={group} />
      <h1 tabIndex={-1} className="line-clamp-2 min-w-0 flex-1 text-title">
        {group.name}
      </h1>
      <div className="flex flex-none items-center gap-5 print:hidden">
        {!isAlone && !hasBalances && (
          <AppLink
            href={settle}
            overlay="push"
            aria-keyshortcuts="s"
            title={`${t("settleUp")} (S)`}
            className="word word-icon"
          >
            <Icon name="transfer" />
            <span className="@max-[38rem]/main:sr-only">{t("settleUp")}</span>
          </AppLink>
        )}
        <AppLink
          href={groupUrl({ g: group.id, view: "settings" })}
          title={count}
          className="hidden min-h-11 items-center @min-[38rem]/main:flex"
        >
          <FaceRow members={people} max={4} />
          <span className="sr-only">{count}</span>
        </AppLink>
        <button
          type="button"
          title={t("invite")}
          onClick={invite}
          className="word word-icon"
        >
          <Icon name="qr" />
          <span className={LABEL}>{t("invite")}</span>
        </button>
      </div>
      {inviting && (
        <InviteDialog group={group} onClose={() => setInviting(false)} />
      )}
    </div>
  );
}

function ViewLinks({ url }: { url: GroupUrl }) {
  const t = useT(messages);
  const v = useT(views);
  const current = mainView(url);
  return (
    <nav aria-label={t("views")} className="mt-[17px] border-b print:hidden">
      <ul className="flex flex-wrap gap-x-5 @min-[39rem]/main:gap-x-6.5">
        {VIEWS.map((view) => (
          <li key={view}>
            <AppLink
              href={groupUrl({ g: url.g, view })}
              aria-current={view === current ? "page" : undefined}
              className={`relative flex min-h-11 items-center font-bold focus-visible:-outline-offset-3 ${
                view === current
                  ? "after:absolute after:inset-x-0 after:-bottom-px after:h-[3px] after:bg-ink"
                  : "text-muted hover:text-ink"
              }`}
            >
              {v(view)}
            </AppLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function View({
  group,
  entries,
  complete,
  url,
  selection,
  onSelect,
}: {
  group: Group;
  entries: Entry[];
  complete: boolean;
  url: GroupUrl;
  selection: Selection;
  onSelect: (selection: Selection) => void;
}): ReactNode {
  switch (mainView(url)) {
    case "insights":
      return (
        <InsightsPanel group={group} entries={entries} complete={complete} />
      );
    case "recurring":
      return <RecurringPanel group={group} />;
    case "activity":
      return <ActivityFeed groupId={group.id} />;
    case "settings":
      return (
        // On a phone it stands in the middle, here below the title and the tabs.
        <div className="*:mx-0">
          <GroupSettings group={group} />
        </div>
      );
    default:
      return (
        <LedgerView
          group={group}
          entries={entries}
          complete={complete}
          url={url}
          selection={selection}
          onSelect={onSelect}
        />
      );
  }
}

function OpenGroup({ id, url }: { id: GroupId; url: GroupUrl }) {
  "use memo";
  const c = useT(common);
  const { status, group, entries, complete, retry } = useGroup(id);
  // A long list takes a while to change, and whatever was pressed must not wait for it.
  const now = useMemo(() => ({ group, entries }), [group, entries]);
  const late = useDeferredValue(now);
  // The first list comes with its group, not after a moment without any entries.
  const listed = late.group ? late : now;
  const isListed = listed === now;
  const view = mainView(url);
  const [picked, setSelection] = useState(NOTHING);
  const selection = visible(
    picked,
    JSON.stringify([view, filtersOf(url)]),
    listed.entries.map((entry) => entry.id),
  );
  const isEditing = Boolean(url.new || url.edit);
  const isOpen = isEditing || Boolean(url.e);
  const isWide = useMedia(WIDE);
  /** The row to go back to when the editor for a new expense closes. */
  const from = useRef<EntryId | null>(null);

  /** The editor of an entry goes back to that entry, everything else to the list. */
  const close = () => {
    const below = groupUrl({
      ...withoutOverlay(url),
      e: url.edit ? url.e : undefined,
    });
    if (url.edit) moveOverlay(below);
    else void closeOverlay(below);
  };
  useCommands({
    new: () => {
      from.current = focusedRow() ?? url.e ?? null;
      (isOpen ? moveOverlay : openOverlay)(
        groupUrl({ ...withoutOverlay(url), new: true }),
      );
    },
    close: isEditing
      ? close
      : selection.ids.length > 0
        ? () => setSelection(NOTHING)
        : isOpen
          ? close
          : undefined,
  });

  const last = useRef<string | undefined>(undefined);
  useEffect(() => {
    // The row that was just saved is about to appear.
    if (!isListed) return;
    if (last.current && !isOpen) leavePanel(getSaved() ?? last.current);
    last.current = isOpen
      ? (url.e ?? url.copy ?? from.current ?? "new")
      : undefined;
    if (!isOpen) from.current = null;
  }, [isOpen, isListed, url.e, url.copy]);

  if (!group) {
    if (status === "missing") return <Gone />;
    return (
      <Desk side={<span />}>
        {status === "failed" ? (
          <ErrorBlock heading="h1" title={c("loadFailed")} onRetry={retry} />
        ) : (
          <div className="mt-34">
            <SkeletonRows rows={12} dense />
          </div>
        )}
      </Desk>
    );
  }
  return (
    <>
      <PrintView
        group={listed.group ?? group}
        entries={listed.entries}
        complete={complete}
        url={url}
      />
      <Desk
        side={
          // On a very wide screen it would only repeat the list of the activity.
          isWide && view === "activity" && !isOpen ? undefined : (
            <Side group={group} entries={entries} url={url} onClose={close} />
          )
        }
        extra={
          // Beside the editor its slab is only a number: the next step is to save.
          <div
            className={`contents ${isEditing ? "[--accent:var(--ground)] [--on:var(--ink)] [&_.slab>:last-child]:underline [&_.slab>:last-child]:decoration-2 [&_.slab>:last-child]:underline-offset-4" : ""}`}
          >
            <BalancesPanel group={group} entries={entries} url={url} />
          </div>
        }
      >
        <Title group={group} url={url} hasBalances={isWide || !isOpen} />
        <ViewLinks url={url} />
        <Boundary key={view}>
          <div className={view === "expenses" ? "" : "pt-6"}>
            <View
              group={listed.group ?? group}
              entries={listed.entries}
              complete={complete}
              url={url}
              selection={selection}
              onSelect={setSelection}
            />
          </div>
        </Boundary>
      </Desk>
      {url.settle && (
        <SettleDialog
          group={group}
          url={url}
          onClose={() => void closeOverlay(groupUrl(withoutOverlay(url)))}
        />
      )}
    </>
  );
}

function Gone() {
  const t = useT(messages);
  return (
    <Desk>
      <EmptyState heading="h1" title={t("gone")} body={t("goneBody")}>
        <AppLink href={groupsUrl()} className="word word-main">
          {t("toGroups")}
        </AppLink>
      </EmptyState>
    </Desk>
  );
}

export function GroupDesk() {
  const url = useGroupUrl();
  return url ? <OpenGroup key={url.g} id={url.g} url={url} /> : <Gone />;
}
