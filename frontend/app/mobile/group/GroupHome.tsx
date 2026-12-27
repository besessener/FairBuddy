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
import { FaceRow } from "../../components/Avatar";
import { Button } from "../../components/Button";
import { ChoiceGroup } from "../../components/ChoiceGroup";
import { GroupBalance } from "../../components/GroupBalance";
import { GroupMark } from "../../components/GroupMark";
import { IconButton } from "../../components/IconButton";
import { SkeletonRows } from "../../components/SkeletonRows";
import { loadFailed } from "../../features/entry/loadFailed";
import { pendingPayments } from "../../features/home/payments";
import { useSync } from "../../hooks/data";
import { useT } from "../../hooks/i18n";
import { useGo } from "../../hooks/screen";
import { balanceOf } from "../../lib/balances";
import type { Entry, EntryId, Group } from "../../lib/client";
import { common, views } from "../../lib/i18n/messages";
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
  loadShortSlab,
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
  () => loadFailed().then((module) => module.FailedItems),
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

/** As high as so many payments that wait for me. */
const heightOf = (count: number) => `${count * 5.5}rem`;
/** The height of the bar, which takes over when the slab has gone under it. */
const BAR = -56;

const MOST_FACES = 5;

function Head({ group, onInvite }: { group: Group; onInvite: () => void }) {
  const t = useT(messages);
  const people = group.members.filter(({ archived }) => !archived);
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <GroupMark group={group} size={36} />
        <h1
          tabIndex={-1}
          className="min-w-0 flex-[1_1_10rem] text-title max-[24rem]:text-[1.5rem]"
        >
          {group.name}
        </h1>
      </div>
      <div className="mt-1 mb-2 flex flex-wrap items-center justify-between gap-x-3">
        <AppLink
          href={groupUrl({ g: group.id, view: "settings" })}
          overlay="push"
          className="flex min-h-11 min-w-0 flex-wrap items-center gap-x-3"
        >
          <FaceRow members={people} max={MOST_FACES} />
          <span
            // The row of faces says how many more there are, and on the smallest phones there is no room.
            className={`text-meta text-muted max-[22.5rem]:sr-only ${people.length > MOST_FACES ? "sr-only" : ""}`}
          >
            {t("people", { count: people.length })}
            <span className="sr-only">, {t("toSettings")}</span>
          </span>
        </AppLink>
        <Button icon="qr" onClick={onInvite} className="ml-auto">
          {t("invite")}
        </Button>
      </div>
    </>
  );
}

/** Brings the payments into view, after the tab with them has opened. */
function usePayments(group: Group) {
  "use memo";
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
  const v = useT(views);
  const payments = usePayments(group);
  const { id } = group;
  /** The same until another group comes, or every row would render with each change. */
  const hrefOf = (e: EntryId, edit?: true) => groupUrl({ g: id, e, edit });
  const [isPast, setIsPast] = useState(false);
  // Loaded as soon as there is a slab, so the bar never takes its colour without its words.
  const [ShortSlab, setShortSlab] = useState<
    Awaited<ReturnType<typeof loadShortSlab>>["ShortSlab"] | null
  >(null);
  const owes = balanceOf(group, group.me) < 0;
  useEffect(() => {
    if (!owes) return;
    loadShortSlab().then(
      (module) => setShortSlab(() => module.ShortSlab),
      // Without a connection there is no short form of it.
      () => {},
    );
  }, [owes]);
  const [asked, setAsked] = useState<Ask | null>(null);
  const view = url.view === "balances" ? "balances" : "expenses";
  const isEmpty = complete && entries.length === 0;
  const pending = new Set(
    pendingPayments(group, entries).map(({ entry }) => entry.id),
  );
  // The group knows how many there are before its entries have come.
  const waiting = entries.length > 0 ? pending.size : group.toConfirm;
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

  const watch = (slab: HTMLElement | null) => {
    if (!slab) return;
    const observer = new IntersectionObserver(
      ([seen]) =>
        setIsPast(!seen!.isIntersecting && seen!.boundingClientRect.top < 0),
      { rootMargin: `${BAR}px 0px 0px` },
    );
    observer.observe(slab);
    return () => observer.disconnect();
  };

  const list = (): ReactNode => {
    if (view === "balances")
      return (
        <Balances group={group} entries={entries} onShown={payments.show} />
      );
    return (
      <EntryList
        group={group}
        // What waits for me stands above already. If it is all there is, a blank list would look broken.
        entries={
          pending.size < entries.length
            ? entries.filter(({ id }) => !pending.has(id))
            : entries
        }
        sort="-date"
        complete={complete}
        hrefOf={hrefOf}
      />
    );
  };
  const news = (
    <div className="empty:hidden">
      {queue.some(({ state }) => state === "failed") && (
        <FailedItems group={group} />
      )}
      {waiting > 0 && (
        // The place of the rows while their code still loads: a tap must not hit what moves in.
        <div style={{ minHeight: heightOf(waiting) }}>
          <PendingPayments group={group} entries={entries} hrefOf={hrefOf} />
        </div>
      )}
    </div>
  );
  return (
    <>
      <Bar
        onBack={() => void go(groupsUrl())}
        slab={
          isPast &&
          owes &&
          ShortSlab && <ShortSlab group={group} onSeveral={payments.open} />
        }
      >
        {!isEmpty && (
          <IconButton
            id="search"
            icon="search"
            label={t("search")}
            onClick={onSearch}
          />
        )}
        <MoreMenu group={group.id} />
      </Bar>
      <Head group={group} onInvite={() => void ask("invite")} />
      {isEmpty ? (
        <>
          {news}
          <EmptyGroup group={group} onAdd={() => void ask("people")} />
        </>
      ) : (
        <>
          <div ref={watch}>
            <GroupBalance
              group={group}
              max={4.125}
              onSeveral={payments.open}
              onOthers={payments.open}
            />
          </div>
          {news}
          <div className="mt-2">
            <ChoiceGroup
              legend={t("view")}
              hideLegend
              value={view}
              onChange={(next) =>
                moveOverlay(
                  groupUrl({ g: group.id, view: next as GroupViewName }),
                )
              }
              options={[
                { value: "expenses", label: v("expenses") },
                { value: "balances", label: v("balances") },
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
