"use client";

import { useEffect, useEffectEvent } from "react";

import { AppLink } from "../../components/AppLink";
import { Slab } from "../../components/Slab";
import { EmptyState } from "../../components/EmptyState";
import { ErrorBlock } from "../../components/ErrorBlock";
import { SkeletonRows } from "../../components/SkeletonRows";
import { useActions, useResource } from "../../hooks/data";
import { useFormat, useT } from "../../hooks/i18n";
import { useOnlineOnly } from "../../hooks/online";
import type { EntryId, Group } from "../../lib/client";
import { ApiError } from "../../lib/data/retry";
import { common } from "../../lib/i18n/messages";
import { showToast } from "../../lib/toast";
import { groupUrl } from "../../lib/urls";
import { localDay } from "../activity/feed";
import { messages } from "./messages";
import { useEntryWords } from "./words/useEntryWords";

/** An entry the list does not have: deleted a while ago, which can be undone, too new for the list, or never there. */
export function GoneEntry({
  group,
  entryId,
  heading: Heading,
  onLive,
}: {
  group: Group;
  entryId: EntryId;
  heading: "h1" | "h2";
  /** It is not deleted: the list has to be read again, and then shows it. */
  onLive: () => void;
}) {
  const t = useT(messages);
  const c = useT(common);
  const format = useFormat();
  const words = useEntryWords(group);
  const { restoreEntry } = useActions();
  const { blocked, guard } = useOnlineOnly();
  const { status, data, error, reload } = useResource(
    `gone:${entryId}`,
    (client, signal) => client.getEntry(group.id, entryId, signal),
  );
  const isLive = data !== null && !data.entry.deletedAt;
  const tell = useEffectEvent(onLive);
  useEffect(() => {
    if (isLive) tell();
  }, [isLive]);
  const isUnknown = error instanceof ApiError && error.code === "not_found";
  if (isUnknown)
    return (
      <div className={Heading === "h1" ? "pt-4" : undefined}>
        <EmptyState
          heading={Heading}
          title={t("unknown")}
          body={t("unknownBody")}
        >
          <AppLink
            href={groupUrl({ g: group.id })}
            overlay="replace"
            className="word word-main"
          >
            {c("back")}
          </AppLink>
        </EmptyState>
      </div>
    );
  if (status === "failed")
    return <ErrorBlock title={c("loadFailed")} onRetry={reload} />;
  if (!data || isLive) return <SkeletonRows rows={3} />;

  const { entry } = data;
  const title = words.title(entry);
  const by = entry.updatedBy;
  const restore = () => {
    const { undo } = restoreEntry(group.id, entry);
    showToast({ text: t("restored", { title }), undo: undo ?? undefined });
  };
  return (
    <div className="pt-2">
      <Heading
        tabIndex={-1}
        className="text-title text-muted line-through wrap-anywhere"
      >
        {title}
      </Heading>
      <p className="mt-3 font-medium">{t("gone")}</p>
      {by && (
        <p className="mt-1 text-muted">
          {`${by.id === group.me ? t("goneByYou") : t("goneBy", { name: by.name })}, ${format.date(localDay(entry.updatedAt), "day")}`}
        </p>
      )}
      <p className="mt-1 text-muted">{t("goneBody")}</p>
      <div className="bleed mt-6">
        <Slab
          icon="undo"
          aria-disabled={blocked}
          onClick={() => guard(restore)}
        >
          {blocked ? c("needsConnection") : t("restore")}
        </Slab>
      </div>
    </div>
  );
}
