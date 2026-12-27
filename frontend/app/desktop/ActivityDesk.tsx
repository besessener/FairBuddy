"use client";

import { PageBar } from "../components/PageBar";
import { useT } from "../hooks/i18n";
import { views } from "../lib/i18n/messages";
import { ActivityFeed } from "./ActivityFeed";
import { Desk } from "./Desk";

export function ActivityDesk() {
  const t = useT(views);
  return (
    <Desk>
      <div className="max-w-5xl [--m:var(--gutter)]">
        <PageBar title={t("activity")} />
        <ActivityFeed />
      </div>
    </Desk>
  );
}
