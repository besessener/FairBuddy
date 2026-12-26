"use client";

import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { use, useEffect, useEffectEvent, useState } from "react";
import { browser } from "react-dom";

import { EditorBones } from "../../components/SkeletonRows";
import { loadFailed } from "../../features/entry/loadFailed";
import { lostItems } from "../../features/entry/lost";
import {
  useActions,
  useAppState,
  useHome,
  useSync,
  useTrialGroups,
} from "../../hooks/data";
import { useT } from "../../hooks/i18n";
import { useGo, useLayout, useTitle } from "../../hooks/screen";
import type { GroupId } from "../../lib/client";
import { getDesktop } from "../../lib/layouts";
import { groupForNewEntry } from "../../lib/groupList";
import { groupsUrl, groupUrl } from "../../lib/urls";
import { HomeScreen } from "../../mobile/home/HomeScreen";
import { Column } from "../Column";
import { messages } from "../messages";
import { GroupsSkeleton } from "./GroupsSkeleton";

const MoveTrialDialog = dynamic(
  () =>
    import("../../features/settings/MoveTrialDialog").then(
      (module) => module.MoveTrialDialog,
    ),
  { ssr: false },
);

const FailedItems = dynamic(
  () => loadFailed().then((module) => module.FailedItems),
  { ssr: false },
);

/** What was not saved is listed in its group. When that is gone it is here. */
function Lost() {
  const { status } = useHome();
  const { queue } = useSync();
  const groups = useAppState((state) => state.groups);
  if (status !== "ready" || lostItems(queue, groups).length === 0) return null;
  return (
    <div className="pt-5 lg:px-8">
      <FailedItems />
    </div>
  );
}

/** Hardly anybody has groups of the trial. It stays to the end, also when they have all been moved. */
function MoveTrial() {
  const isNeeded = useTrialGroups().length > 0;
  const [isThere, setIsThere] = useState(isNeeded);
  if (isNeeded && !isThere) setIsThere(true);
  return isThere && <MoveTrialDialog />;
}

/** `?new=1`, from the tab bar or the icon of the app: on to the editor, or to the first group. */
function useNewEntry(): boolean {
  const asked = useSearchParams().get("new") === "1";
  const { status } = useHome();
  const groups = useAppState((state) => state.groups);
  const { readLast } = useActions();
  const go = useGo();
  const ready = asked && status === "ready";

  const leave = useEffectEvent(async () => {
    const last = await readLast<GroupId>("group");
    const group = groupForNewEntry(Object.values(groups), last);
    const url = group
      ? groupUrl({ g: group.id, new: true })
      : groupsUrl({ create: true });
    await go(url, { replace: true });
  });
  useEffect(() => {
    if (ready) void leave();
  }, [ready]);
  return asked && status !== "failed";
}

export function GroupsPage() {
  use(browser());
  const t = useT(messages);
  const layout = useLayout();
  const leaving = useNewEntry();
  useTitle(t("home"));

  if (layout === "mobile" && leaving)
    return (
      <Column>
        <EditorBones />
      </Column>
    );
  if (!layout || leaving) return <GroupsSkeleton />;
  if (layout === "desktop") {
    const { GroupsDesk } = getDesktop();
    return (
      <>
        <Lost />
        <GroupsDesk />
        <MoveTrial />
      </>
    );
  }
  return (
    <Column>
      <Lost />
      <HomeScreen />
      <MoveTrial />
    </Column>
  );
}
