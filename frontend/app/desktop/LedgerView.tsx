"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { AppLink } from "../components/AppLink";
import { Button } from "../components/Button";
import { EmptyState } from "../components/EmptyState";
import { Icon } from "../components/Icon";
import { useSync } from "../hooks/data";
import { useLanguage, useT } from "../hooks/i18n";
import { useOnlineOnly } from "../hooks/online";
import type { Entry, Group } from "../lib/client";
import { getSaved, markSaved, subscribeSaved } from "../lib/forms/saved";
import { categories, common } from "../lib/i18n/messages";
import { filterEntries, type Filters, sortEntries } from "../lib/ledger";
import { moveOverlay, openOverlay } from "../lib/navigate";
import { type GroupUrl, groupUrl, withoutOverlay } from "../lib/urls";
import { focusedRow, stayHere, stepRow } from "./focus";
import { Ledger } from "./Ledger";
import { messages } from "./messages";
import { extend, type Selection, toggle, toggleAll } from "./selection";
import { Active, BulkBar, Toolbar } from "./Toolbar";
import { useCommands } from "./useCommands";
import { useDelete } from "./useDelete";
import { filtersOf, isFiltered } from "../lib/filters";
import { NO_FILTERS, sortOf, sortParam } from "./view";
import { loadDraftRow, loadFailed, loadPending, loadQuickRow } from "./preload";

const DraftRow = dynamic(
  () => loadDraftRow().then((module) => module.DraftRow),
  { ssr: false },
);
const FailedItems = dynamic(
  () => loadFailed().then((module) => module.FailedItems),
  { ssr: false },
);
const PendingPayments = dynamic(
  () => loadPending().then((module) => module.PendingPayments),
  { ssr: false },
);
const AddPeopleDialog = dynamic(
  () =>
    import("../features/member/AddPeopleDialog").then(
      (module) => module.AddPeopleDialog,
    ),
  { ssr: false },
);

const QuickRow = dynamic(
  () => loadQuickRow().then((module) => module.QuickRow),
  { ssr: false, loading: () => <div className="h-12 border-b" /> },
);

const nothing = () => null;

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
      <Button icon="plus" onClick={() => setAdding(true)}>
        {t("addPeople")}
      </Button>
      {adding && (
        <AddPeopleDialog group={group} onClose={() => setAdding(false)} />
      )}
    </EmptyState>
  );
}

function Empty({ group, url }: { group: Group; url: GroupUrl }) {
  const t = useT(messages);
  const c = useT(common);
  if (group.members.filter(({ archived }) => !archived).length < 2) {
    return <Nobody group={group} />;
  }
  return (
    <EmptyState title={t("empty")} body={t("emptyBody")}>
      <AppLink
        href={groupUrl({ ...withoutOverlay(url), new: true })}
        overlay="push"
        className="button button-primary"
      >
        <Icon name="plus" />
        {c("addExpense")}
      </AppLink>
    </EmptyState>
  );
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
  const { queue } = useSync();
  const search = useRef<HTMLInputElement>(null);
  const { rows, filters, sort, view } = useRows(group, entries, url);
  const ids = rows.map(({ id }) => id);
  const picked = rows.filter(({ id }) => selection.ids.includes(id));
  const { remove: onDelete, dialog } = useDelete(group, url, ids);
  const fresh = useSyncExternalStore(subscribeSaved, getSaved, nothing);

  // Shown once: the row fades to its usual colour.
  useEffect(() => {
    if (!fresh) return;
    const timer = setTimeout(() => markSaved(null), 1500);
    return () => clearTimeout(timer);
  }, [fresh]);

  const base = withoutOverlay(url);
  const isOver = Boolean(url.e || url.new);
  const overlay = isOver ? "replace" : "push";
  const show = isOver ? moveOverlay : openOverlay;
  const change = (next: Partial<GroupUrl>) =>
    moveOverlay(groupUrl({ ...url, ...next }));
  const onFilter = (next: Partial<Filters>) => change(next);
  const hrefOf = (id: string, action?: "edit" | "copy") =>
    groupUrl(
      action === "copy"
        ? { ...base, new: true, copy: id }
        : { ...base, e: id, edit: action === "edit" },
    );
  const onExport = (list: Entry[]) => () =>
    void import("../features/export/save").then(({ saveCsv }) =>
      saveCsv(group, list, language),
    );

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

  if (entries.length === 0 && complete) {
    return (
      <div className="pt-6">
        <Empty group={group} url={url} />
      </div>
    );
  }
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
      <div className="empty:hidden *:mt-4">
        {hasFailed && <FailedItems group={group} />}
        <PendingPayments group={group} entries={entries} />
      </div>
      <div className="[--ledger-top:3.5rem]">
        <div className="sticky top-0 z-20 -mx-1 bg-background/95 px-1">
          {picked.length > 0 ? (
            <BulkBar
              group={group}
              picked={picked}
              onExport={onExport(picked)}
              onDelete={() => onDelete(picked)}
              onClear={() => onSelect({ ...selection, ids: [], anchor: null })}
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
              search={search}
            />
          )}
        </div>
        {isFiltered(filters) && (
          <Active
            group={group}
            rows={rows}
            complete={complete}
            filters={filters}
            onFilter={onFilter}
          />
        )}
        {rows.length === 0 && complete ? (
          <EmptyState
            title={
              filters.q ? t("nothingFor", { query: filters.q }) : t("nothing")
            }
            body={t("nothingBody")}
          >
            <Button onClick={() => onFilter(NO_FILTERS)}>
              {t("clearSearch")}
            </Button>
          </EmptyState>
        ) : (
          <Ledger
            group={group}
            entries={rows}
            sort={sort}
            onSort={(next) => change({ sort: sortParam(next) })}
            view={view}
            openId={url.e}
            freshId={fresh}
            waiting={waiting}
            picked={selection.ids}
            onPickAll={() => onSelect(toggleAll(selection, ids))}
            top={<QuickRow />}
            pinned={<DraftRow group={group} url={url} />}
            hrefOf={hrefOf}
            overlay={overlay}
            onPick={(id, range) =>
              onSelect(
                range ? extend(selection, id, ids) : toggle(selection, id),
              )
            }
            onDelete={(entry) => onDelete([entry])}
            onBlocked={online ? undefined : () => guard(() => undefined)}
          />
        )}
        {!complete && rows.length > 0 && (
          <p
            role="status"
            className="py-3 text-center text-small text-muted-foreground"
          >
            {t("olderLoading")}
          </p>
        )}
      </div>
    </>
  );
}
