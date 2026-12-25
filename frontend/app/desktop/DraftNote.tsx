"use client";

import { useEffect, useState } from "react";

import { AppLink } from "../components/AppLink";
import { Icon } from "../components/Icon";
import { IconButton } from "../components/IconButton";
import { useActions } from "../hooks/data";
import { useT } from "../hooks/i18n";
import type { EntryId, Group } from "../lib/client";
import { type Draft, hasContent, type KeptDraft } from "../lib/forms/draft";
import { handOver } from "../lib/forms/handoff";
import { type GroupUrl, groupUrl, withoutOverlay } from "../lib/urls";
import { SMALL_ICON } from "./looks";
import { messages } from "./messages";

interface Found {
  /** Null: a new expense. */
  entryId: EntryId | null;
  draft: Draft;
}

/**
 * What somebody began and left, until it is saved or thrown away. Beside the line for a new expense, because a row
 * of its own would push the others away from under the pointer.
 */
export function DraftNote({ group, url }: { group: Group; url: GroupUrl }) {
  const t = useT(messages);
  const { readDraft, writeDraft } = useActions();
  const [found, setFound] = useState<Found | null>(null);
  const [edited, setEdited] = useState<EntryId | null>(null);
  const editing = url.edit ? url.e : undefined;
  if (editing && editing !== edited) setEdited(editing);
  const isOpen = Boolean(url.new || url.edit);

  useEffect(() => {
    if (isOpen) return;
    let isGone = false;
    void (async () => {
      for (const entryId of [null, edited]) {
        const kept = await readDraft<KeptDraft>(entryId ?? group.id);
        if (isGone) return;
        if (kept && hasContent(kept.draft)) {
          return setFound({ entryId, draft: kept.draft });
        }
      }
      setFound(null);
    })();
    return () => {
      isGone = true;
    };
  }, [isOpen, edited, group.id, readDraft]);

  if (!found || isOpen) return null;
  const { entryId, draft } = found;
  const { title } = draft;
  const base = withoutOverlay(url);
  return (
    <p className="flex max-w-1/2 flex-none items-center gap-1 pr-1.5 pl-2">
      <AppLink
        href={groupUrl(
          entryId
            ? { ...base, e: entryId, edit: true }
            : { ...base, new: true },
        )}
        overlay={url.e ? "replace" : "push"}
        // Goes on at once, without asking whether to.
        onClick={() => handOver(entryId ?? group.id, draft)}
        className="flex min-h-9 min-w-0 items-center gap-2 rounded-control bg-accent-soft px-3 text-small font-semibold pointer-coarse:min-h-11"
      >
        <Icon name="edit" size={16} />
        <span className="truncate">
          {title ? t("draft", { title }) : t("draftUntitled")}
        </span>
      </AppLink>
      <IconButton
        icon="trash"
        label={t("draftDiscard")}
        className={SMALL_ICON}
        onClick={() => {
          void writeDraft(entryId ?? group.id, null);
          setFound(null);
        }}
      />
    </p>
  );
}
