"use client";

import dynamic from "next/dynamic";
import { Activity, type ReactNode, useLayoutEffect, useRef } from "react";

import {
  EditorBones,
  GroupBones,
  SkeletonRows,
} from "../../components/SkeletonRows";
import { useGroup } from "../../hooks/data";
import { useGroupUrl } from "../../hooks/screen";
import type { Entry, EntryId, Group } from "../../lib/client";
import { getSaved, markSaved } from "../../lib/forms/saved";
import { closeOverlay } from "../../lib/navigate";
import { type GroupUrl, groupUrl, withoutOverlay } from "../../lib/urls";
import { loadEditor } from "../loadEditor";
import { loadEntry, loadViews, loadSettle, usePreload } from "../preload";
import { GroupHome } from "./GroupHome";

const wait = () => (
  <div className="pt-14">
    <SkeletonRows rows={6} />
  </div>
);
const EditorScreen = dynamic(
  () => loadEditor().then((module) => module.EditorScreen),
  { ssr: false, loading: EditorBones },
);
const EntryScreen = dynamic(
  () => loadEntry().then((module) => module.EntryScreen),
  { ssr: false, loading: wait },
);
const SettlePanel = dynamic(async () => (await loadSettle()).SettlePanel, {
  ssr: false,
});
const ViewScreen = dynamic(
  () => loadViews().then((module) => module.ViewScreen),
  { ssr: false, loading: wait },
);
const NoGroup = dynamic(
  () => import("../empty/NoGroup").then((module) => module.NoGroup),
  { ssr: false },
);

interface Data {
  group: Group;
  entries: Entry[];
  complete: boolean;
}

/** What covers the group at this address, and a name for it. Null: nothing. */
function coverOf(
  url: GroupUrl,
  data: Data,
): { name: string; screen: ReactNode } | null {
  const { group } = data;
  if (url.new || url.edit)
    return { name: `edit ${url.e} ${url.copy}`, screen: <EditorScreen /> };
  if (url.settle)
    return {
      name: "settle",
      screen: (
        <SettlePanel
          group={group}
          payer={url.payer ?? null}
          payee={url.payee ?? null}
          wide={false}
          onClose={() => void closeOverlay(groupUrl(withoutOverlay(url)))}
        />
      ),
    };
  if (url.e)
    return { name: `entry ${url.e}`, screen: <EntryScreen group={group} /> };
  const { view } = url;
  if (!view || view === "expenses" || view === "balances") return null;
  return { name: view, screen: <ViewScreen {...data} view={view} /> };
}

/** The row on screen: behind a search, the whole list is still there, but hidden. */
function rowOf(id: EntryId | null | undefined): HTMLElement | undefined {
  const rows = document.querySelectorAll<HTMLElement>(`[data-entry="${id}"]`);
  return [...rows].find((row) => row.checkVisibility());
}

/** The list keeps its place while something covers it, and the focus comes back to where it was. */
function useReturn(cover: string | null, entry: EntryId | undefined) {
  const place = useRef({ y: 0, focused: null as Element | null });
  const last = useRef(entry);
  const isFirst = useRef(true);

  useLayoutEffect(() => {
    if (entry) last.current = entry;
  }, [entry]);
  useLayoutEffect(() => {
    const isStart = isFirst.current;
    isFirst.current = false;
    if (cover) {
      if (!isStart) scrollTo(0, 0);
      return;
    }
    if (!isStart) {
      const { y, focused } = place.current;
      const saved = rowOf(getSaved());
      const settle = () => {
        scrollTo(0, y);
        if (saved) saved.scrollIntoView({ block: "nearest" });
      };
      settle();
      // Browsers put back a place of their own after this.
      requestAnimationFrame(settle);
      const target =
        saved ||
        rowOf(last.current) ||
        (focused?.isConnected && focused) ||
        document.querySelector("main h1");
      (target as HTMLElement | null)?.focus({ preventScroll: true });
    }
    last.current = undefined;
    const onScroll = () => {
      place.current.y = scrollY;
    };
    const onFocus = ({ target }: FocusEvent) => {
      place.current.focused = target as Element;
    };
    addEventListener("scroll", onScroll, { passive: true });
    addEventListener("focusin", onFocus);
    return () => {
      removeEventListener("scroll", onScroll);
      removeEventListener("focusin", onFocus);
      // What was new has been seen.
      markSaved(null);
    };
  }, [cover]);
}

function Open({ url, ...data }: Data & { url: GroupUrl }) {
  const cover = coverOf(url, data);
  useReturn(cover?.name ?? null, url.e);
  usePreload();
  return (
    <>
      <Activity mode={cover ? "hidden" : "visible"}>
        <GroupHome {...data} url={url} />
      </Activity>
      {cover?.screen}
    </>
  );
}

function Found({ url }: { url: GroupUrl }) {
  const { status, group, entries, complete, retry } = useGroup(url.g);
  if (status === "missing") return <NoGroup />;
  if (group)
    return (
      <Open url={url} group={group} entries={entries} complete={complete} />
    );
  if (status === "failed") return <NoGroup onRetry={retry} />;
  return url.new || url.edit ? <EditorBones /> : <GroupBones />;
}

/** Everything that lives at `/group/`: the group, and on top of it an entry, the editor or another view. */
export function GroupScreen() {
  const url = useGroupUrl();
  return url ? <Found key={url.g} url={url} /> : <NoGroup />;
}
