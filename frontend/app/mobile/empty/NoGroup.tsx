"use client";

import { AppLink } from "../../components/AppLink";
import { EmptyState } from "../../components/EmptyState";
import { ErrorBlock } from "../../components/ErrorBlock";
import { useT } from "../../hooks/i18n";
import { common } from "../../lib/i18n/messages";
import { groupsUrl } from "../../lib/urls";
import { messages } from "./messages";

/** In place of a group that did not load, or that is not mine. */
export function NoGroup({ onRetry }: { onRetry?: () => void }) {
  const t = useT(messages);
  const c = useT(common);
  if (onRetry) return <ErrorBlock title={c("loadFailed")} onRetry={onRetry} />;
  return (
    <EmptyState heading="h1" title={t("noAccess")}>
      <AppLink href={groupsUrl()} className="word word-main">
        {t("toGroups")}
      </AppLink>
    </EmptyState>
  );
}
