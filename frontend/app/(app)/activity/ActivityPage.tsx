"use client";

import { use } from "react";
import { browser } from "react-dom";

import { PageBar } from "../../components/PageBar";
import { ActivityFeed } from "../../features/activity/ActivityFeed";
import { useT } from "../../hooks/i18n";
import { useLayout, useTitle } from "../../hooks/screen";
import { getDesktop } from "../../lib/layouts";
import { Column } from "../Column";
import { messages } from "../messages";
import { ActivitySkeleton } from "./ActivitySkeleton";

export function ActivityPage() {
  use(browser());
  const t = useT(messages);
  const layout = useLayout();
  useTitle(t("activity"));

  if (!layout) return <ActivitySkeleton />;
  if (layout === "desktop") {
    const { ActivityDesk } = getDesktop();
    return <ActivityDesk />;
  }
  return (
    <Column>
      <PageBar title={t("activity")} />
      <ActivityFeed />
    </Column>
  );
}
