"use client";

import { use } from "react";
import { browser } from "react-dom";

import { PageBar } from "../../components/PageBar";
import { SettingsSections } from "../../features/settings/SettingsSections";
import { useT } from "../../hooks/i18n";
import { useLayout, useTitle } from "../../hooks/screen";
import { getDesktop } from "../../lib/layouts";
import { Column } from "../Column";
import { messages } from "../messages";
import { SettingsSkeleton } from "./SettingsSkeleton";

export function SettingsPage() {
  use(browser());
  const t = useT(messages);
  const layout = useLayout();
  useTitle(t("settings"));

  if (!layout) return <SettingsSkeleton />;
  if (layout === "desktop") {
    const { SettingsDesk } = getDesktop();
    return <SettingsDesk />;
  }
  return (
    <Column>
      <PageBar title={t("settings")} />
      <SettingsSections />
    </Column>
  );
}
