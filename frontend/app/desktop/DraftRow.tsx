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

/** What somebody began and left, pinned above all rows until it is saved or thrown away. */
export function DraftRow({ group, url }: { group: Group; url: GroupUrl }) {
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
    <tr className="hover:bg-muted [&>td]:h-13 [&>td]:border-b">
      <td className="text-center text-muted-foreground">
        <span className="inline-grid align-middle">
          <Icon name="edit" size={16} />
        </span>
      </td>
      <td colSpan={2} className="px-2">
        <AppLink
          data-row
          href={groupUrl(
            entryId
              ? { ...base, e: entryId, edit: true }
              : { ...base, new: true },
          )}
          overlay={url.e ? "replace" : "push"}
          // Goes on at once, without asking whether to.
          onClick={() => handOver(entryId ?? group.id, draft)}
          className="block truncate rounded-tag text-[0.9375rem] font-semibold italic"
        >
          {title ? t("draft", { title }) : t("draftUntitled")}
        </AppLink>
      </td>
      <td className="hidden @min-[52rem]/ledger:table-cell" />
      <td className="hidden @min-[64rem]/ledger:table-cell" />
      <td className="px-2 text-right text-small text-muted-foreground">
        {t("draftContinue")}
      </td>
      <td className="hidden @min-[40rem]/ledger:table-cell" />
      <td>
        <IconButton
          icon="trash"
          label={t("draftDiscard")}
          className={SMALL_ICON}
          onClick={() => {
            void writeDraft(entryId ?? group.id, null);
            setFound(null);
          }}
        />
      </td>
    </tr>
  );
}
