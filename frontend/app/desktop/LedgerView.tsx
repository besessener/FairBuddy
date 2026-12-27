"use client";

import {
  useDeferredValue,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { AppLink } from "../components/AppLink";
import { Button } from "../components/Button";
import { EmptyState } from "../components/EmptyState";
import { pendingPayments } from "../features/home/payments";
import { useSync } from "../hooks/data";
import { useFormat, useLanguage, useT } from "../hooks/i18n";
import { useOnlineOnly } from "../hooks/online";
import { announce } from "../lib/announce";
import type { Entry, Group } from "../lib/client";
import { focusAmount } from "../lib/forms/focusAmount";
import { getSaved, markSaved, subscribeSaved } from "../lib/forms/saved";
import type { Language } from "../lib/i18n/core";
import { categories, common } from "../lib/i18n/messages";
import { filterEntries, sortEntries, totals } from "../lib/find";
import type { Filters, Sort } from "../lib/ledger";
import { moveOverlay, openOverlay } from "../lib/navigate";
import { type GroupUrl, groupUrl, withoutOverlay } from "../lib/urls";
import { focusedRow, stayHere, stepRow } from "./focus";
import { Ledger, LedgerFrame } from "./Ledger";
import type { RowActions } from "./LedgerRow";
import { messages } from "./messages";
import { onDemand } from "./onDemand";
import { extend, type Selection, toggle, toggleAll } from "./selection";
import { Active, BulkBar, Toolbar } from "./Toolbar";
import { useCommands } from "./useCommands";
import { useDelete } from "./useDelete";
import { filtersOf, isFiltered } from "../lib/filters";
import { NO_FILTERS, sortOf, sortParam } from "./view";
import {
  loadDraftNote,
  loadFailed,
  loadPending,
  loadQuickRow,
} from "./preload";

const DraftNote = onDemand(() =>
  loadDraftNote().then((module) => module.DraftNote),
);
const FailedItems = onDemand(() =>
  loadFailed().then((module) => module.FailedItems),
);
/** As high as so many payments that wait for me, or the list would jump under the pointer. */
function Waiting({ count }: { count: number }) {
  return Array.from({ length: count }, (_, at) => (
    <div key={at} className="h-22 @min-[34rem]/main:h-15" />
  ));
}
const PendingPayments = onDemand(
  () => loadPending().then((module) => module.PendingPayments),
  ({ group, entries }) => (
    <Waiting count={pendingPayments(group, entries).length} />
  ),
);
const AddPeopleDialog = onDemand(() =>
  import("../features/member/AddPeopleDialog").then(
    (module) => module.AddPeopleDialog,
  ),
);
const QuickRow = onDemand(
  () => loadQuickRow().then((module) => module.QuickRow),
  () => <div className="h-12" />,
);

const nothing = () => null;

// Not inside the component, or the compiler would leave all of it alone.
const exportRows = (group: Group, list: Entry[], language: Language) =>
  void import("../features/export/save").then(({ saveCsv }) =>
    saveCsv(group, list, language),
  );

/** What matches the filter of the address, in its order. */
export function useRows(group: Group, entries: Entry[], url: GroupUrl) {
  "use memo";
  const category = useT(categories);
  const filters = filtersOf(url);
  const sort = sortOf(url.sort);
  const rows = sortEntries(
    filterEntries(entries, filters, group, category),
    sort,
    group,
  );
  return { rows, filters, sort, view: JSON.stringify([filters, sort]) };
}

function Nobody({ group }: { group: Group }) {
  const t = useT(messages);
  const [adding, setAdding] = useState(false);
  return (
    <EmptyState title={t("alone")} body={t("aloneBody")}>
      <Button variant="main" onClick={() => setAdding(true)}>
        {t("addPeople")}
      </Button>
      {adding && (
        <AddPeopleDialog group={group} onClose={() => setAdding(false)} />
      )}
    </EmptyState>
  );
}

/** What the filters leave over, in words. It is also said, and so is that nothing is filtered any more. */
function useResult(group: Group, rows: Entry[], isFiltered: boolean): string {
  const t = useT(messages);
  const format = useFormat();
  const sum = totals(rows, group.me);
  const count = rows.length;
  const text = isFiltered
    ? t("result", {
        count,
        total: format.money(sum.spent, group.currency),
        share: format.money(sum.share, group.currency),
      })
    : t("allShown", { count });
  const wasFiltered = useRef(false);
  useEffect(() => {
    if (!isFiltered && !wasFiltered.current) return;
    const timer = setTimeout(() => {
      wasFiltered.current = isFiltered;
      announce(text);
    }, 500);
    return () => clearTimeout(timer);
  }, [text, isFiltered]);
  return text;
}

function Empty({ url }: { url: GroupUrl }) {
  const t = useT(messages);
  const c = useT(common);
  return (
    <EmptyState title={t("empty")} body={t("emptyBody")}>
      <AppLink
        href={groupUrl({ ...withoutOverlay(url), new: true })}
        // The editor beside it is open: a second step in the history would keep it there after saving.
        overlay={url.new ? "replace" : "push"}
        onClick={url.new ? focusAmount : undefined}
        className="word word-main"
      >
        {c("addExpense")}
      </AppLink>
    </EmptyState>
  );
}

interface Actions extends Required<RowActions> {
  onSort: (sort: Sort) => void;
  onPickAll: () => void;
}

/** The same functions for as long as the list is there, so that it does not render again with everything else. */
function useSteady(actions: Actions): Actions {
  const latest = useRef(actions);
  useEffect(() => {
    latest.current = actions;
  });
  const [steady] = useState<Actions>(() => ({
    onSort: (sort) => latest.current.onSort(sort),
    onPickAll: () => latest.current.onPickAll(),
    onPick: (...args) => latest.current.onPick(...args),
    onDelete: (...args) => latest.current.onDelete(...args),
    onBlocked: () => latest.current.onBlocked(),
  }));
  return steady;
}

export function LedgerView({
  group,
  entries,
  complete,
  url,
  selection,
  onSelect,
}: {
  group: Group;
  entries: Entry[];
  complete: boolean;
  url: GroupUrl;
  selection: Selection;
  onSelect: (selection: Selection) => void;
}) {
  "use memo";
  const t = useT(messages);
  const language = useLanguage();
  const { guard, online } = useOnlineOnly();
  // These too change rows, which can wait a moment.
  const queue = useDeferredValue(useSync().queue);
  const search = useRef<HTMLInputElement>(null);
  const { rows, filters, sort, view } = useRows(group, entries, url);
  const ids = rows.map(({ id }) => id);
  const picks = new Set(selection.ids);
  const picked = rows.filter(({ id }) => picks.has(id));
  const { remove: onDelete, dialog } = useDelete(group, url, ids);
  const fresh = useDeferredValue(
    useSyncExternalStore(subscribeSaved, getSaved, nothing),
  );

  // Shown once: the row fades to its usual colour.
  useEffect(() => {
    if (!fresh) return;
    const timer = setTimeout(() => markSaved(null), 1500);
    return () => clearTimeout(timer);
  }, [fresh]);

  const hasFilter = isFiltered(filters);
  const result = useResult(group, rows, hasFilter);

  const base = withoutOverlay(url);
  const isOver = Boolean(url.e || url.new);
  // Changes every row, which can wait until the editor has opened or closed.
  const overlay = useDeferredValue(isOver ? "replace" : "push");
  const show = isOver ? moveOverlay : openOverlay;
  const change = (next: Partial<GroupUrl>) =>
    moveOverlay(groupUrl({ ...url, ...next }));
  const onFilter = (next: Partial<Filters>) => change(next);
  /** For buttons that go away with the filter. */
  const onUnfilter = (next: Partial<Filters>) => {
    change(next);
    search.current?.focus();
  };
  const hrefOf = (id: string, action?: "edit" | "copy") =>
    groupUrl(
      action === "copy"
        ? { ...base, new: true, copy: id }
        : { ...base, e: id, edit: action === "edit" },
    );
  const onExport = (list: Entry[]) => () => exportRows(group, list, language);

  const current = () => focusedRow() ?? url.e;
  const entryOf = (id: string | undefined) =>
    rows.find((entry) => entry.id === id);
  const step = (by: 1 | -1) => () => {
    const id = stepRow(by, url.e);
    if (!id || !url.e || url.edit || id === url.e) return;
    stayHere();
    moveOverlay(hrefOf(id));
  };
  const withRow = (action: (entry: Entry) => void) => () => {
    const entry = entryOf(current());
    if (entry) action(entry);
  };
  useCommands({
    export: onExport(rows),
    print: () => print(),
    search: () => search.current?.select(),
    next: step(1),
    previous: step(-1),
    select: withRow(({ id }) => onSelect(toggle(selection, id))),
    range: withRow(({ id }) => onSelect(extend(selection, id, ids))),
    edit: withRow(({ id, kind }) => {
      if (kind !== "payment") guard(() => show(hrefOf(id, "edit")));
    }),
    duplicate: withRow(({ id, kind }) => {
      if (kind !== "payment") show(hrefOf(id, "copy"));
    }),
    delete: () => {
      if (picked.length > 0) onDelete(picked);
      else withRow((entry) => onDelete([entry]))();
    },
  });

  /** From the search on into the list. */
  const onResults = (wish: "first" | "only") => {
    const [only, another] = rows;
    if (wish === "only" && only && !another) show(hrefOf(only.id));
    else stepRow(1, undefined);
  };

  const steady = useSteady({
    onSort: (next) => change({ sort: sortParam(next) }),
    onPickAll: () => onSelect(toggleAll(selection, ids)),
    onPick: (id, range) =>
      onSelect(range ? extend(selection, id, ids) : toggle(selection, id)),
    onDelete: (entry) => onDelete([entry]),
    onBlocked: () => guard(() => undefined),
  });

  const isEmpty = entries.length === 0 && complete;
  const isAlone =
    isEmpty && group.members.filter(({ archived }) => !archived).length < 2;
  const hasTable = rows.length > 0 || !complete;
  const hasFailed = queue.some(
    ({ groupId, state }) => groupId === group.id && state === "failed",
  );
  const waiting = new Set(
    queue
      .filter(
        ({ groupId, state }) => groupId === group.id && state === "waiting",
      )
      .map(({ entryId }) => entryId ?? ""),
  );
  return (
    <>
      {dialog}
      <div className="[--m:var(--gutter)] empty:hidden">
        {hasFailed && <FailedItems group={group} />}
        {entries.length === 0 ? (
          <Waiting count={group.toConfirm} />
        ) : (
          <PendingPayments group={group} entries={entries} />
        )}
      </div>
      <div className={isEmpty ? "pt-6" : "[--ledger-top:3rem]"}>
        {!isEmpty && (
          <div className="sticky top-0 z-20 -mx-(--gutter) bg-ground px-(--gutter)">
            {picked.length > 0 ? (
              <BulkBar
                group={group}
                picked={picked}
                onExport={onExport(picked)}
                onDelete={() => onDelete(picked)}
                onClear={() =>
                  onSelect({ ...selection, ids: [], anchor: null })
                }
              />
            ) : (
              <Toolbar
                group={group}
                entries={entries}
                filters={filters}
                onFilter={onFilter}
                sort={sort}
                onSort={(next) => change({ sort: sortParam(next) })}
                onExport={onExport(rows)}
                onResults={onResults}
                search={search}
              />
            )}
          </div>
        )}
        {hasFilter && (
          <Active
            group={group}
            filters={filters}
            onFilter={onUnfilter}
            result={complete ? result : t("searching")}
          />
        )}
        {isAlone ? (
          <Nobody group={group} />
        ) : (
          // The line for a new expense stays the same one, also when the first entry or a search changes what is
          // around it. Of a table it is the first row, so it lies in the gap below the head.
          <LedgerFrame group={group} entries={rows}>
            <div
              className={`flex h-12 items-center border-b ${hasTable ? "absolute inset-x-0 top-9" : ""}`}
            >
              <div className="min-w-0 flex-1">
                <QuickRow />
              </div>
              <DraftNote group={group} url={url} />
            </div>
            {isEmpty ? (
              <Empty url={url} />
            ) : !hasTable ? (
              <EmptyState
                title={
                  filters.q
                    ? t("nothingFor", { query: filters.q })
                    : t("nothing")
                }
                body={t("nothingBody")}
              >
                <Button onClick={() => onUnfilter(NO_FILTERS)}>
                  {t("clearSearch")}
                </Button>
              </EmptyState>
            ) : (
              <Ledger
                group={group}
                entries={rows}
                sort={sort}
                view={view}
                url={url}
                freshId={fresh}
                waiting={waiting}
                picked={selection.ids}
                overlay={overlay}
                onSort={steady.onSort}
                onPickAll={steady.onPickAll}
                onPick={steady.onPick}
                onDelete={steady.onDelete}
                onBlocked={online ? undefined : steady.onBlocked}
              />
            )}
          </LedgerFrame>
        )}
        {!complete && rows.length > 0 && (
          <p role="status" className="py-3 text-meta text-muted">
            {t("olderLoading")}
          </p>
        )}
      </div>
    </>
  );
}
