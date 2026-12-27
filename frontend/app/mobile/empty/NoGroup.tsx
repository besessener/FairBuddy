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
  return (
    <div className="pt-6">
      {onRetry ? (
        <ErrorBlock heading="h1" title={c("loadFailed")} onRetry={onRetry} />
      ) : (
        <EmptyState heading="h1" title={t("noAccess")} body={t("noAccessBody")}>
          <AppLink href={groupsUrl()} className="word word-main">
            {t("toGroups")}
          </AppLink>
        </EmptyState>
      )}
    </div>
  );
}
