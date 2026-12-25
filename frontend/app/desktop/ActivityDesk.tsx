"use client";

import dynamic from "next/dynamic";
import { PageBar } from "../components/PageBar";
import { SkeletonRows } from "../components/SkeletonRows";
import { useT } from "../hooks/i18n";
import { Desk } from "./Desk";
import { messages } from "./messages";
import { loadActivity } from "./preload";

const ActivityFeed = dynamic(
  () => loadActivity().then((module) => module.ActivityFeed),
  { ssr: false, loading: () => <SkeletonRows rows={5} /> },
);

export function ActivityDesk() {
  const t = useT(messages);
  return (
    <Desk>
      <div className="mx-auto max-w-176">
        <PageBar title={t("activity")} />
        <ActivityFeed />
      </div>
    </Desk>
  );
}
