"use client";

import dynamic from "next/dynamic";
import { use, useEffect } from "react";
import { browser } from "react-dom";

import { useActions, useAppState } from "../../hooks/data";
import { useT } from "../../hooks/i18n";
import { useGroupUrl, useLayout, useTitle } from "../../hooks/screen";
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

export function GroupPage() {
  use(browser());
  const t = useT(messages);
  const layout = useLayout();
  const url = useGroupUrl();
  const group = useAppState((state) => (url ? state.groups[url.g] : undefined));
  useTitle(group?.name ?? t("home"));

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

  const beside =
    group && url && !url.view && !url.new && !url.edit && !url.settle;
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
        <aside className="hidden pt-4 pr-6 md:block">
          <div className="sticky top-4 max-h-[calc(100dvh-2rem)] overflow-y-auto">
            <BalancePanel group={group} />
          </div>
        </aside>
      )}
    </div>
  );
}
