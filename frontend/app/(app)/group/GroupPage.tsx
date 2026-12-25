"use client";

import dynamic from "next/dynamic";
import { use, useEffect } from "react";
import { browser } from "react-dom";

import { useActions, useAppState } from "../../hooks/data";
import { useT } from "../../hooks/i18n";
import { isTask, useGroupUrl, useLayout, useTitle } from "../../hooks/screen";
import { common, kinds } from "../../lib/i18n/messages";
import { getDesktop } from "../../lib/layouts";
import { GroupScreen } from "../../mobile/group/GroupScreen";
import { Column } from "../Column";
import { messages } from "../messages";
import { GroupSkeleton } from "./GroupSkeleton";

const BalancePanel = dynamic(
  () =>
    import("../../components/BalancePanel").then(
      (module) => module.BalancePanel,
    ),
  { ssr: false },
);

/**
 * What is on top comes first, so that tabs and steps in the history can be told apart. Only here: under an overlay
 * the group and its views stay in the page.
 */
function useGroupTitle(): string {
  const t = useT(messages);
  const c = useT(common);
  const kind = useT(kinds);
  const url = useGroupUrl();
  const group = useAppState((state) => (url ? state.groups[url.g] : undefined));
  const entry = useAppState((state) =>
    url?.e ? state.entries[url.g]?.[url.e] : undefined,
  );
  if (!url || !group) return t("home");
  const { view } = url;
  let top = view && view !== "expenses" ? t(view) : null;
  if (entry) top = entry.title || kind(entry.kind);
  if (entry && url.edit) top = `${c("edit")}: ${top}`;
  if (url.settle) top = t("settle");
  if (url.new) top = t("newExpense");
  return top ? `${top} · ${group.name}` : group.name;
}

export function GroupPage() {
  use(browser());
  const layout = useLayout();
  const url = useGroupUrl();
  const group = useAppState((state) => (url ? state.groups[url.g] : undefined));
  useTitle(useGroupTitle());

  const known = group?.id;
  const { writeLast } = useActions();
  useEffect(() => {
    if (known) void writeLast("group", known);
  }, [known, writeLast]);

  if (!layout) return <GroupSkeleton />;
  if (layout === "desktop") {
    const { GroupDesk } = getDesktop();
    return <GroupDesk />;
  }

  const beside = group && !url?.view && !isTask(url);
  return (
    <div
      className={
        beside
          ? "mx-auto max-w-250 md:grid md:grid-cols-[minmax(0,1fr)_17.5rem]"
          : ""
      }
    >
      <Column>
        <GroupScreen />
      </Column>
      {beside && (
        <aside className="hidden pt-4 pr-(--m) md:block">
          <div className="sticky top-4 max-h-[calc(100dvh-2rem)] overflow-y-auto">
            <BalancePanel group={group} />
          </div>
        </aside>
      )}
    </div>
  );
}
