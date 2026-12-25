"use client";

import {
  type CSSProperties,
  memo,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";

import { useFormat, useT } from "../hooks/i18n";
import type { Entry, EntryId, Group } from "../lib/client";
import { byMonth, type Section, sectionsOf, type Sort } from "../lib/ledger";
import { type GroupUrl, groupUrl, withoutOverlay } from "../lib/urls";
import { LedgerRow, type RowActions } from "./LedgerRow";
import { EFFECT, PAYER, SPLIT } from "./looks";
import { messages } from "./messages";
import { moneyRoom } from "./room";
import { type Column, directionOf, nextSort } from "./view";

const FIRST = 60;
const STEP = 100;

function SortHead({
  column,
  sort,
  onSort,
  className,
  children,
}: {
  column: Column;
  sort: Sort;
  onSort: (sort: Sort) => void;
  className: string;
  children: ReactNode;
}) {
  const direction = directionOf(sort, column);
  return (
    <th scope="col" aria-sort={direction} className={`px-2 ${className}`}>
      <button
        type="button"
        onClick={() => onSort(nextSort(sort, column))}
        className={`-mx-1 inline-flex min-h-8 items-center gap-1 rounded-tag px-1 uppercase hover:text-foreground ${direction ? "text-foreground" : ""}`}
      >
        {children}
        <svg
          viewBox="0 0 8 12"
          className="h-3 w-2 flex-none"
          fill="currentColor"
          aria-hidden="true"
        >
          <path
            d="M4 0 7.5 4.5h-7Z"
            opacity={direction === "ascending" ? 1 : 0.3}
          />
          <path
            d="M4 12 .5 7.5h7Z"
            opacity={direction === "descending" ? 1 : 0.3}
          />
        </svg>
      </button>
    </th>
  );
}

function AllBox({
  picked,
  count,
  onToggle,
}: {
  picked: number;
  count: number;
  onToggle: () => void;
}) {
  const t = useT(messages);
  const ref = useRef<HTMLInputElement>(null);
  const some = picked > 0 && picked < count;
  useEffect(() => {
    ref.current!.indeterminate = some;
  }, [some]);
  return (
    <input
      ref={ref}
      type="checkbox"
      aria-label={t("selectAll")}
      checked={count > 0 && picked === count}
      onChange={onToggle}
      className="check mx-auto block size-5"
    />
  );
}

function MonthHead({ group, block }: { group: Group; block: Section }) {
  "use memo";
  const t = useT(messages);
  const format = useFormat();
  const total = format.money(block.total, group.currency);
  return (
    <tr className="text-label text-muted-foreground">
      <th
        scope="rowgroup"
        colSpan={3}
        className="h-11 pt-3 pb-1 pl-4 text-left align-bottom font-medium"
      >
        {format.date(`${block.month}-01`, "month")}
      </th>
      <td className={PAYER} />
      <td className={SPLIT} />
      <td className="px-2 pt-3 pb-1 text-right align-bottom font-body text-small font-normal tracking-normal whitespace-nowrap normal-case tabular-nums">
        <span className="sr-only">{t("monthTotal", { amount: total })}</span>
        <span aria-hidden="true">{total}</span>
      </td>
      <td className={EFFECT} />
      <td />
    </tr>
  );
}

/** Presses itself when it comes near. */
function More({ onMore }: { onMore: () => void }) {
  const t = useT(messages);
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const button = ref.current!;
    const observer = new IntersectionObserver(
      ([entry]) => entry!.isIntersecting && button.click(),
      { rootMargin: "800px" },
    );
    observer.observe(button);
    return () => observer.disconnect();
  }, []);
  return (
    <button
      ref={ref}
      type="button"
      onClick={onMore}
      className="button button-quiet w-full"
    >
      {t("showMore")}
    </button>
  );
}

/** All that the rows show of a group. New balances alone leave it as it was, and so all rows but the saved one. */
function useShown(group: Group): Group {
  const [shown, setShown] = useState(group);
  const isSame = (["id", "me", "members", "currency"] as const).every(
    (key) => shown[key] === group[key],
  );
  if (!isSame) setShown(group);
  return isSame ? shown : group;
}

/** Many rows: it renders only when something about them changes, whatever else happens on the page. */
export const Ledger = memo(function Ledger({
  group,
  entries,
  sort,
  onSort,
  view,
  url,
  freshId,
  waiting,
  picked,
  onPickAll,
  overlay,
  ...actions
}: {
  group: Group;
  entries: Entry[];
  sort: Sort;
  onSort: (sort: Sort) => void;
  /** Changes with filter and order: then the list starts from the top. */
  view: string;
  url: GroupUrl;
  /** The row that has just been saved. */
  freshId: EntryId | null;
  /** Not sent yet. */
  waiting: ReadonlySet<EntryId>;
  picked: readonly EntryId[];
  onPickAll: () => void;
  overlay: "push" | "replace";
} & RowActions) {
  "use memo";
  const t = useT(messages);
  const [shown, setShown] = useState({ view, limit: FIRST });
  const limit = shown.view === view ? shown.limit : FIRST;
  const table = useRef<HTMLTableElement>(null);
  const picks = new Set(picked);
  const base = withoutOverlay(url);
  const ofRows = useShown(group);
  const format = useFormat();
  const sections = sectionsOf(entries, sort, limit);
  const totals = byMonth(entries).map(({ total }) => total);
  const room = moneyRoom(entries, totals, group, format.money);

  // The title is the real link; the rest of its row only makes the target larger.
  useEffect(() => {
    const element = table.current!;
    const onClick = (event: MouseEvent) => {
      const target = event.target as Element;
      if (target.closest("a, button, input, label, [popover]")) return;
      if (getSelection()?.isCollapsed === false) return;
      const link = target.closest("tr")?.querySelector("a[data-row]");
      link?.dispatchEvent(new MouseEvent("click", event));
    };
    element.addEventListener("click", onClick);
    return () => element.removeEventListener("click", onClick);
  }, []);

  return (
    // Longer amounts make their columns wider. The list then counts as narrower by just that, and so has fewer columns.
    <div
      data-ledger
      style={{ "--room": `${room}rem` } as CSSProperties}
      className="@container/ledger pr-[calc(var(--room)*2)]"
    >
      <div className="-mr-[calc(var(--room)*2)]">
        <table
          ref={table}
          data-testid="ledger-root"
          className="w-full table-fixed border-separate [border-spacing:0]"
        >
          <caption className="sr-only">
            {t("ledger", { group: group.name })}
          </caption>
          <thead className="@min-[32rem]/ledger:sticky top-(--ledger-top) z-10 text-label text-muted-foreground">
            <tr className="[&>th]:h-10 [&>th]:border-b [&>th]:bg-card [&>th]:font-medium">
              <th scope="col" className="w-11">
                <AllBox
                  picked={picked.length}
                  count={entries.length}
                  onToggle={onPickAll}
                />
              </th>
              <SortHead
                column="date"
                sort={sort}
                onSort={onSort}
                className="w-22 text-left"
              >
                {t("date")}
              </SortHead>
              <SortHead
                column="title"
                sort={sort}
                onSort={onSort}
                className="text-left"
              >
                {t("colTitle")}
              </SortHead>
              <SortHead
                column="payer"
                sort={sort}
                onSort={onSort}
                className={`${PAYER} w-32 text-left`}
              >
                {t("payer")}
              </SortHead>
              <th scope="col" className={`${SPLIT} w-24 px-2 text-left`}>
                {t("colSplit")}
              </th>
              <SortHead
                column="amount"
                sort={sort}
                onSort={onSort}
                className="w-[calc(7rem+var(--room))] text-right"
              >
                {t("colAmount")}
              </SortHead>
              <th
                scope="col"
                className={`${EFFECT} w-[calc(7rem+var(--room))] px-2 text-right whitespace-nowrap`}
              >
                {t("colEffect")}
              </th>
              <th scope="col" className="w-12">
                <span className="sr-only">{t("colActions")}</span>
              </th>
            </tr>
          </thead>
          {sections.map((block) => (
            <tbody key={block.month ?? "all"}>
              {block.month && <MonthHead group={group} block={block} />}
              {block.entries.map((entry) => (
                <LedgerRow
                  key={entry.id}
                  group={ofRows}
                  entry={entry}
                  inMonth={block.month !== null}
                  isOpen={entry.id === url.e}
                  isFresh={entry.id === freshId}
                  isPicked={picks.has(entry.id)}
                  isWaiting={waiting.has(entry.id)}
                  href={groupUrl({ ...base, e: entry.id })}
                  editHref={groupUrl({ ...base, e: entry.id, edit: true })}
                  copyHref={groupUrl({ ...base, new: true, copy: entry.id })}
                  overlay={overlay}
                  {...actions}
                />
              ))}
            </tbody>
          ))}
        </table>
        {entries.length > limit && (
          <More
            key={limit}
            onMore={() => setShown({ view, limit: limit + STEP })}
          />
        )}
      </div>
    </div>
  );
});
