"use client";

import dynamic from "next/dynamic";

import { SkeletonRows } from "../../components/SkeletonRows";
import { useT } from "../../hooks/i18n";
import type { Entry, Group } from "../../lib/client";
import { views } from "../../lib/i18n/messages";
import { closeOverlay } from "../../lib/navigate";
import { groupUrl } from "../../lib/urls";
import { Bar } from "../Bar";

const wait = () => <SkeletonRows rows={6} />;
const loadActivity = () => import("../../features/activity/ActivityFeed");
const loadInsights = () => import("../../features/insights/InsightsPanel");
const loadRecurring = () => import("../../features/recurring/RecurringPanel");
const loadSettings = () => import("../../features/groupSettings/GroupSettings");
export const LOADERS = [
  loadActivity,
  loadInsights,
  loadRecurring,
  loadSettings,
];

const ActivityFeed = dynamic(async () => (await loadActivity()).ActivityFeed, {
  ssr: false,
  loading: wait,
});
const InsightsPanel = dynamic(
  async () => (await loadInsights()).InsightsPanel,
  { ssr: false, loading: wait },
);
const RecurringPanel = dynamic(
  async () => (await loadRecurring()).RecurringPanel,
  { ssr: false, loading: wait },
);
const GroupSettings = dynamic(
  async () => (await loadSettings()).GroupSettings,
  { ssr: false, loading: wait },
);

/** The parts of a group that its menu leads to. */
export function ViewScreen({
  view,
  ...data
}: {
  group: Group;
  entries: Entry[];
  complete: boolean;
  view: "activity" | "insights" | "recurring" | "settings";
}) {
  const t = useT(views);
  const { group } = data;
  const panels = {
    activity: <ActivityFeed groupId={group.id} />,
    insights: <InsightsPanel {...data} />,
    recurring: <RecurringPanel group={group} />,
    settings: <GroupSettings group={group} />,
  };
  return (
    <>
      <Bar
        title={t(view)}
        group={group}
        onBack={() => void closeOverlay(groupUrl({ g: group.id }))}
      />
      <div className={view === "activity" ? "pt-4" : "pt-2"}>
        {panels[view]}
      </div>
    </>
  );
}
