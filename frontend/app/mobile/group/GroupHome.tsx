"use client";

import dynamic from "next/dynamic";
import {
  Activity,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { AppLink } from "../../components/AppLink";
import { AvatarStack } from "../../components/AvatarStack";
import { BalanceDisplay } from "../../components/BalanceDisplay";
import { Button } from "../../components/Button";
import { ChoiceGroup } from "../../components/ChoiceGroup";
import { GroupMark } from "../../components/GroupMark";
import { IconButton } from "../../components/IconButton";
import { SkeletonRows } from "../../components/SkeletonRows";
import { pendingPayments } from "../../features/home/payments";
import { useSync } from "../../hooks/data";
import { useT } from "../../hooks/i18n";
import { useGo } from "../../hooks/screen";
import { balanceOf, balancesOf, totalsOf } from "../../lib/balances";
import type { Entry, Group, Transfer } from "../../lib/client";
import { transfers } from "../../lib/domain/transfers";
import { common } from "../../lib/i18n/messages";
import { closeOverlay, moveOverlay, openOverlay } from "../../lib/navigate";
import { showToast } from "../../lib/toast";
import {
  type GroupUrl,
  type GroupViewName,
  groupsUrl,
  groupUrl,
  withoutOverlay,
} from "../../lib/urls";
import { Bar } from "../Bar";
import type { Ask } from "../empty/AskDialog";
import {
  loadAsk,
  loadBalances,
  loadMenu,
  loadPending,
  loadSearch,
} from "../preload";
import { EntryList } from "./EntryList";
import { filtersOf, isFiltered as isFilteredBy } from "../../lib/filters";
import { messages } from "./messages";

const wait = () => <SkeletonRows rows={4} />;
const Balances = dynamic(
  () => loadBalances().then((module) => module.Balances),
  { ssr: false, loading: wait },
);
const FailedItems = dynamic(
  () =>
    import("../../features/entry/FailedItems").then(
      (module) => module.FailedItems,
    ),
  { ssr: false },
);
const PendingPayments = dynamic(
  () => loadPending().then((module) => module.PendingPayments),
  { ssr: false },
);
const MoreMenu = dynamic(() => loadMenu().then((module) => module.MoreMenu), {
  ssr: false,
  loading: () => <span className="size-11" />,
});
const EmptyGroup = dynamic(
  () => import("../empty/EmptyGroup").then((module) => module.EmptyGroup),
  { ssr: false },
);
const Search = dynamic(() => loadSearch().then((module) => module.Search), {
  ssr: false,
});
const AskDialog = dynamic(() => loadAsk().then((module) => module.AskDialog), {
  ssr: false,
});

/** As high as so many payments that wait for me, each a card with a gap below. */
const heightOf = (cards: number) => `${cards * 9.25 - 0.75}rem`;

function Head({ group, onInvite }: { group: Group; onInvite: () => void }) {
  const t = useT(messages);
  const people = group.members.filter(({ archived }) => !archived);
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <GroupMark group={group} />
        <h1
          tabIndex={-1}
          className="min-w-0 flex-[1_1_10rem] text-title-lg wrap-anywhere"
        >
          {group.name}
        </h1>
      </div>
      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3">
        <AppLink
          href={groupUrl({ g: group.id, view: "settings" })}
          overlay="push"
          className="flex min-h-11 min-w-0 flex-wrap items-center gap-x-2 rounded-control pr-2"
        >
          <AvatarStack members={people} />
          <span className="text-small text-muted-foreground">
            {t("people", { count: people.length })}
            <span className="sr-only">, {t("toSettings")}</span>
          </span>
        </AppLink>
        <Button
          variant="quiet"
          icon="qr"
          onClick={onInvite}
          className="-mr-3 ml-auto"
        >
          {t("invite")}
        </Button>
      </div>
    </>
  );
}

/** Brings the payments into view, after the segment with them has opened. */
function usePayments(group: Group) {
  const isWanted = useRef(false);
  const show = () => {
    const heading = document.getElementById("fewest");
    if (!isWanted.current || !heading) return;
    isWanted.current = false;
    heading.scrollIntoView();
    heading.focus({ preventScroll: true });
  };
  const open = () => {
    isWanted.current = true;
    moveOverlay(groupUrl({ g: group.id, view: "balances" }));
    show();
  };
  return { open, show };
}

function SettleUp({
  group,
  payments,
  onPayments,
}: {
  group: Group;
  payments: Transfer[];
  /** With several payments, somebody has to pick one first. */
  onPayments: () => void;
}) {
  const t = useT(messages);
  const mine = payments.filter(({ from, to }) => [from, to].includes(group.me));
  const [only, another] = mine;
  if (!only || another)
    return (
      <Button onClick={onPayments} className="grow">
        {t("settleUp")}
      </Button>
    );
  return (
    <AppLink
      href={groupUrl({
        g: group.id,
        settle: true,
        payer: only.from,
        payee: only.to,
      })}
      overlay="push"
      className="button grow"
    >
      {t("settleUp")}
    </AppLink>
  );
}

function Balance({
  group,
  onPayments,
}: {
  group: Group;
  onPayments: () => void;
}) {
  const payments = transfers(balancesOf(group));
  const settled = payments.length === 0;
  const isEven = balanceOf(group, group.me) === 0;
  // Only when the last debt goes away while somebody looks, the ÷ comes to rest.
  const [wasOpen, setWasOpen] = useState(!settled);
  if (!settled && !wasOpen) setWasOpen(true);
  return (
    <div className="mt-2 flex flex-wrap items-end justify-between gap-x-4 gap-y-3 rounded-card bg-card p-4 card-lift">
      <BalanceDisplay
        totals={totalsOf(group)}
        settle={settled && wasOpen}
        others={payments.length}
        onOthers={onPayments}
      />
      {!isEven && (
        <SettleUp group={group} payments={payments} onPayments={onPayments} />
      )}
    </div>
  );
}

function Main({
  group,
  entries,
  complete,
  url,
  onSearch,
}: {
  group: Group;
  entries: Entry[];
  complete: boolean;
  url: GroupUrl;
  onSearch: () => void;
}) {
  "use memo";
  const t = useT(messages);
  const go = useGo();
  const { online, queue } = useSync();
  const c = useT(common);
  const payments = usePayments(group);
  const [asked, setAsked] = useState<Ask | null>(null);
  const view = url.view === "balances" ? "balances" : "expenses";
  const isEmpty = complete && entries.length === 0;
  const waiting = pendingPayments(group, entries).length;
  /** Its code comes first: what cannot be loaded must not take the page along. */
  const ask = async (next: Ask) => {
    const isLoaded = await loadAsk().then(
      () => true,
      () => false,
    );
    if (online || (isLoaded && next === "people")) setAsked(next);
    else showToast({ text: c("needsConnection") });
  };
  const close = () => {
    setAsked(null);
    // With people in it, the button that opened the dialog is gone.
    requestAnimationFrame(() => {
      if (document.activeElement !== document.body) return;
      document.querySelector<HTMLElement>("main h1")?.focus();
    });
  };

  const list = (): ReactNode => {
    if (view === "balances")
      return (
        <Balances group={group} entries={entries} onShown={payments.show} />
      );
    return (
      <EntryList
        group={group}
        entries={entries}
        sort="-date"
        complete={complete}
        hrefOf={(e) => groupUrl({ g: group.id, e })}
      />
    );
  };
  return (
    <>
      <Bar onBack={() => void go(groupsUrl())}>
        {!isEmpty && (
          <IconButton
            id="search"
            icon="search"
            label={t("search")}
            onClick={onSearch}
          />
        )}
        <MoreMenu group={group} entries={entries} />
      </Bar>
      <Head group={group} onInvite={() => void ask("invite")} />
      <div className="mt-4 mb-3 space-y-3 empty:hidden">
        {queue.some(({ state }) => state === "failed") && (
          <FailedItems group={group} />
        )}
        {waiting > 0 && (
          // The place of the cards while their code still loads: a tap must not hit what moves in.
          <div style={{ minHeight: heightOf(waiting) }}>
            <PendingPayments group={group} entries={entries} />
          </div>
        )}
      </div>
      {isEmpty ? (
        <EmptyGroup group={group} onAsk={(next) => void ask(next)} />
      ) : (
        <>
          <Balance group={group} onPayments={payments.open} />
          <div className="mt-5 mb-5">
            <ChoiceGroup
              legend={t("view")}
              hideLegend
              look="segments"
              value={view}
              onChange={(next) =>
                moveOverlay(
                  groupUrl({ g: group.id, view: next as GroupViewName }),
                )
              }
              options={[
                { value: "expenses", label: t("expenses") },
                { value: "balances", label: t("balances") },
              ]}
            />
          </div>
          {list()}
        </>
      )}
      {asked && <AskDialog asked={asked} group={group} onClose={close} />}
    </>
  );
}

/** The group itself: its balance and its entries, or a search in them. */
export function GroupHome({
  group,
  entries,
  complete,
  url: full,
}: {
  group: Group;
  entries: Entry[];
  complete: boolean;
  url: GroupUrl;
}) {
  "use memo";
  const url = withoutOverlay(full);
  const [isAsked, setIsAsked] = useState(false);
  const isFiltered = isFilteredBy(filtersOf(url));
  const isSearching = isAsked || isFiltered;

  // The search has a step of its own in the history, though its address is the same at first.
  useEffect(() => {
    if (!isAsked) return;
    const onBack = () => {
      const { overlay } = (history.state ?? {}) as { overlay?: boolean };
      if (!overlay) setIsAsked(false);
    };
    addEventListener("popstate", onBack);
    return () => removeEventListener("popstate", onBack);
  }, [isAsked]);

  // The list comes back where it was, with the focus on the button that opened the search.
  const place = useRef({ isSearching, y: 0 });
  useLayoutEffect(() => {
    if (place.current.isSearching === isSearching) return;
    place.current.isSearching = isSearching;
    const y = isSearching ? 0 : place.current.y;
    scrollTo(0, y);
    if (isSearching) return;
    requestAnimationFrame(() => scrollTo(0, y));
    document.getElementById("search")?.focus({ preventScroll: true });
  }, [isSearching]);

  const shared = { group, entries, complete, url };
  return (
    <>
      <Activity mode={isSearching ? "hidden" : "visible"}>
        <Main
          {...shared}
          onSearch={() => {
            place.current.y = scrollY;
            setIsAsked(true);
            openOverlay(groupUrl({ g: group.id }));
          }}
        />
      </Activity>
      {isSearching && (
        <Search
          {...shared}
          isAsked={isAsked}
          onClose={() => {
            setIsAsked(false);
            void closeOverlay(groupUrl({ g: group.id }));
          }}
        />
      )}
    </>
  );
}
