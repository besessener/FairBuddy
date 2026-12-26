"use client";

import {
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { Button } from "../../components/Button";
import { Money } from "../../components/Money";
import { Spinner } from "../../components/Spinner";
import { useEntryWords } from "../../features/entry/words/useEntryWords";
import { useActions, useSync } from "../../hooks/data";
import { useFormat, useT } from "../../hooks/i18n";
import type { Entry, EntryId, Group } from "../../lib/client";
import { todayLocal } from "../../lib/clock";
import { getSaved, subscribeSaved } from "../../lib/forms/saved";
import type { Sort } from "../../lib/ledger";
import { openOverlay } from "../../lib/navigate";
import { common } from "../../lib/i18n/messages";
import { showToast } from "../../lib/toast";
import { loadEntry } from "../preload";
import { messages } from "./messages";
import { EntryRow } from "./EntryRow";
import { sectionsOf } from "../../lib/ledger";
import { FIRST_ROWS, MORE_ROWS, rowsFor } from "./list";

/** Presses itself a little before it comes into view. */
function MoreButton({ onMore }: { onMore: () => void }) {
  const t = useT(messages);
  const button = useRef<HTMLButtonElement>(null);
  const more = useEffectEvent(onMore);
  useEffect(() => {
    const observer = new IntersectionObserver(
      (seen) => seen.some((entry) => entry.isIntersecting) && more(),
      { rootMargin: "800px" },
    );
    observer.observe(button.current!);
    return () => observer.disconnect();
  }, []);
  return (
    <Button ref={button} onClick={onMore}>
      {t("showMore")}
    </Button>
  );
}

/** Entries, a heading for each month, the days in the margin. */
export function EntryList({
  group,
  entries,
  sort,
  complete,
  hrefOf,
}: {
  group: Group;
  entries: Entry[];
  sort: Sort;
  /** False while older entries are still on their way. */
  complete: boolean;
  hrefOf: (id: EntryId, edit?: true) => string;
}) {
  "use memo";
  const t = useT(messages);
  const format = useFormat();
  // The list is there twice while somebody searches.
  const id = useId();
  const { online, queue } = useSync();
  const saved = useSyncExternalStore(subscribeSaved, getSaved, () => null);
  const [limit, setLimit] = useState(FIRST_ROWS);
  const c = useT(common);
  const words = useEntryWords(group);
  const { deleteEntries } = useActions();
  const [asked, setAsked] = useState<
    | (Awaited<ReturnType<typeof loadEntry>> & { entry: Entry; time: number })
    | null
  >(null);
  const sayOffline = () => showToast({ text: c("needsConnection") });
  const edit = (id: EntryId) =>
    online ? openOverlay(hrefOf(id, true)) : sayOffline();
  /** At once, so that the row is gone before it could come back. Only a series needs more code, for its question. */
  const remove = (entry: Entry) => {
    if (!online) return sayOffline();
    if (entry.ruleId)
      return void loadEntry().then(
        (code) =>
          setAsked((last) => ({ ...code, entry, time: (last?.time ?? 0) + 1 })),
        sayOffline,
      );
    const { undo } = deleteEntries(group.id, [entry.id]);
    showToast({ text: words.deleted(entry), undo: undo ?? undefined });
  };
  const today = todayLocal();
  const rows = rowsFor(limit, entries, saved);
  const waiting = new Set(online ? [] : queue.map(({ entryId }) => entryId));

  return (
    // While there is a toast, the last row can be scrolled clear of it.
    <div className="max-md:[body:has(.toast)_&]:pb-20">
      {sectionsOf(entries, sort, rows).map(({ month, total, entries }) => (
        <section
          key={month}
          className="not-first:mt-2"
          aria-labelledby={month ? id + month : undefined}
        >
          {month && (
            <div className="flex min-h-8 flex-wrap items-center justify-between gap-x-3 text-meta text-muted">
              <h2 id={id + month}>{format.date(`${month}-01`, "month")}</h2>
              <span>
                <span className="sr-only">{t("total")} </span>
                <Money amount={total} currency={group.currency} />
              </span>
            </div>
          )}
          {/* A row that is pushed aside leaves at the edge of the page. */}
          <ul className="bleed overflow-x-clip px-(--m)">
            {entries.map((entry, index) => (
              <EntryRow
                key={entry.id}
                group={group}
                entry={entry}
                href={hrefOf(entry.id)}
                day={
                  month
                    ? {
                        number: Number(entry.date.slice(8)),
                        name: format.date(
                          entry.date,
                          entry.date === today ? "short" : "weekday",
                        ),
                        isFirst: entry.date !== entries[index - 1]?.date,
                      }
                    : null
                }
                isNew={entry.id === saved}
                isWaiting={waiting.has(entry.id)}
                onEdit={() => edit(entry.id)}
                onDelete={() => remove(entry)}
              />
            ))}
          </ul>
        </section>
      ))}
      {entries.length > rows && (
        <MoreButton key={rows} onMore={() => setLimit(rows + MORE_ROWS)} />
      )}
      {!complete && entries.length <= rows && (
        <p className="flex min-h-11 items-center gap-2 text-meta text-muted">
          <Spinner />
          {t("loadingOlder")}
        </p>
      )}
      {asked && (
        <asked.DeleteEntry key={asked.time} group={group} entry={asked.entry} />
      )}
    </div>
  );
}
