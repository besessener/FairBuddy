"use client";

import { type ReactNode, useState } from "react";

import { useActions } from "../hooks/data";
import { useT } from "../hooks/i18n";
import { useOnlineOnly } from "../hooks/online";
import type { Entry, EntryId, Group } from "../lib/client";
import { haptic } from "../lib/haptics";
import { closeOverlay } from "../lib/navigate";
import { showToast } from "../lib/toast";
import { type GroupUrl, groupUrl, withoutOverlay } from "../lib/urls";
import { focusRow } from "./focus";
import { messages } from "./messages";
import { onDemand } from "./onDemand";
import { loadRepeating } from "./preload";
import { neighbour } from "./selection";
import { useEntryWords } from "../features/entry/words/useEntryWords";

const DeleteRepeating = onDemand(() =>
  loadRepeating().then((module) => module.DeleteRepeating),
);

/**
 * With one Undo for all of them. The focus goes on to the next row, and a panel about a deleted entry closes.
 * Only a single one that repeats asks first, in `dialog`.
 */
export function useDelete(
  group: Group,
  url: GroupUrl,
  /** The rows on the screen, for where the focus goes. */
  shown: EntryId[],
): { remove: (entries: Entry[]) => void; dialog: ReactNode } {
  const t = useT(messages);
  const actions = useActions();
  const words = useEntryWords(group);
  const { guard } = useOnlineOnly();
  const [asked, setAsked] = useState<{ entry: Entry; time: number } | null>(
    null,
  );

  const goOn = (gone: EntryId[]) => {
    const next = neighbour(shown, gone);
    if (url.e && gone.includes(url.e)) {
      void closeOverlay(groupUrl(withoutOverlay(url)));
    }
    // After the list has lost its rows.
    setTimeout(() => next && focusRow(next));
  };
  const remove = (gone: Entry[]) =>
    guard(() => {
      const [first, ...others] = gone;
      if (!first) return;
      if (first.ruleId && others.length === 0) {
        const time = (asked?.time ?? 0) + 1;
        return setAsked({ entry: first, time });
      }
      const ids = gone.map(({ id }) => id);
      const { undo } = actions.deleteEntries(group.id, ids);
      haptic("tap");
      showToast({
        text:
          others.length === 0
            ? t("deleted", { title: words.title(first) })
            : t("deletedMany", { count: gone.length }),
        undo: undo ?? undefined,
      });
      goOn(ids);
    });

  return {
    remove,
    dialog: asked && (
      <DeleteRepeating
        key={asked.time}
        group={group}
        entry={asked.entry}
        onDeleted={() => goOn([asked.entry.id])}
      />
    ),
  };
}
