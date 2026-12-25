"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";

import { useFormat, useT } from "../hooks/i18n";
import type { Entry, EntryId, Group } from "../lib/client";
import { type Section, sectionsOf, type Sort } from "../lib/ledger";
import { LedgerRow, type RowActions } from "./LedgerRow";
import { EFFECT, PAYER, SPLIT } from "./looks";
import { messages } from "./messages";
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

export function Ledger({
  group,
  entries,
  sort,
  onSort,
  view,
  openId,
  freshId,
  waiting,
  picked,
  onPickAll,
  top,
  pinned,
  hrefOf,
  overlay,
  ...actions
}: {
  group: Group;
  entries: Entry[];
  sort: Sort;
  onSort: (sort: Sort) => void;
  /** Changes with filter and order: then the list starts from the top. */
  view: string;
  openId: EntryId | undefined;
  /** The row that has just been saved. */
  freshId: EntryId | null;
  /** Not sent yet. */
  waiting: ReadonlySet<EntryId>;
  picked: readonly EntryId[];
  onPickAll: () => void;
  /** A row above all others, for the draft. */
  pinned?: ReactNode;
  /** Above the head. */
  top?: ReactNode;
  hrefOf: (id: EntryId, action?: "edit" | "copy") => string;
  overlay: "push" | "replace";
} & RowActions) {
  "use memo";
  const t = useT(messages);
  const [shown, setShown] = useState({ view, limit: FIRST });
  const limit = shown.view === view ? shown.limit : FIRST;
  const table = useRef<HTMLTableElement>(null);
  const picks = new Set(picked);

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
    <div
      data-ledger
      className="@container/ledger rounded-card bg-card card-lift"
    >
      {top}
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
              className="w-28 text-right"
            >
              {t("colAmount")}
            </SortHead>
            <th
              scope="col"
              className={`${EFFECT} w-28 px-2 text-right whitespace-nowrap`}
            >
              {t("colEffect")}
            </th>
            <th scope="col" className="w-12">
              <span className="sr-only">{t("colActions")}</span>
            </th>
          </tr>
        </thead>
        {pinned && <tbody>{pinned}</tbody>}
        {sectionsOf(entries, sort, limit).map((block) => (
          <tbody key={block.month ?? "all"}>
            {block.month && <MonthHead group={group} block={block} />}
            {block.entries.map((entry) => (
              <LedgerRow
                key={entry.id}
                group={group}
                entry={entry}
                inMonth={block.month !== null}
                isOpen={entry.id === openId}
                isFresh={entry.id === freshId}
                isPicked={picks.has(entry.id)}
                isWaiting={waiting.has(entry.id)}
                href={hrefOf(entry.id)}
                editHref={hrefOf(entry.id, "edit")}
                copyHref={hrefOf(entry.id, "copy")}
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
  );
}
