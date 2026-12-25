"use client";

import dynamic from "next/dynamic";
import { useState } from "react";

import { Button } from "../../components/Button";
import { Icon } from "../../components/Icon";
import {
  type QueueItem,
  useActions,
  useAppState,
  useSync,
} from "../../hooks/data";
import { useT } from "../../hooks/i18n";
import type { Group } from "../../lib/client";
import { errorKey, errors } from "../../lib/i18n/errors";
import { common } from "../../lib/i18n/messages";
import { loadConflict } from "./loadConflict";
import { messages } from "./messages";
import { useEntryWords } from "./words/useEntryWords";

const ConflictDialog = dynamic(loadConflict, { ssr: false });

const CONFLICTS = ["version_conflict", "entry_deleted"];

function useTitle(group: Group) {
  const t = useT(messages);
  const words = useEntryWords(group);
  const entries = useAppState((state) => state.entries[group.id]);
  return ({ mutation, entryId, current }: QueueItem) => {
    if (mutation.kind === "entry.create")
      return t("failedCreate", { title: words.title(mutation.entry) });
    const entry = entries?.[entryId ?? ""] ?? current;
    if (!entry) return t("failedOther");
    const title = words.title(entry);
    return mutation.kind === "entry.delete"
      ? t("failedDelete", { title })
      : t("failedUpdate", { title });
  };
}

/** What the server did not take, with a way out for each. Renders nothing while all is well. */
export function FailedItems({ group }: { group: Group }) {
  const t = useT(messages);
  const c = useT(common);
  const e = useT(errors);
  const titleOf = useTitle(group);
  const { queue } = useSync();
  const { retry, discard } = useActions();
  const [reviewed, setReviewed] = useState<string | null>(null);
  const failed = queue.filter(
    ({ state, groupId }) => state === "failed" && groupId === group.id,
  );
  if (failed.length === 0) return null;

  return (
    <section
      aria-label={t("failedTitle", { count: failed.length })}
      className="rounded-card border-2 border-destructive bg-card px-4"
    >
      <ul className="divide-y">
        {failed.map((item) => {
          const isConflict = CONFLICTS.includes(item.error ?? "");
          const reason = e(errorKey(item.error ?? "internal", [], item.kind));
          return (
            <li key={item.id} className="py-3">
              <div className="flex gap-2">
                <span className="pt-0.5 text-destructive">
                  <Icon name="warning" />
                </span>
                <div className="min-w-0">
                  <p className="font-semibold wrap-anywhere">{titleOf(item)}</p>
                  <p className="text-small text-muted-foreground">
                    {isConflict ? t("conflictTitle") : t("failed", { reason })}
                  </p>
                </div>
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {isConflict ? (
                  <Button onClick={() => setReviewed(item.id)}>
                    {t("review")}
                  </Button>
                ) : (
                  <Button onClick={() => retry(item.id)}>{c("retry")}</Button>
                )}
                <Button variant="quiet" onClick={() => discard(item.id)}>
                  {t("discard")}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
      {reviewed && (
        <ConflictDialog
          queueItem={reviewed}
          onClose={() => setReviewed(null)}
        />
      )}
    </section>
  );
}
