"use client";

import {
  type CSSProperties,
  memo,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";

import { Icon } from "../components/Icon";
import { useFormat, useT } from "../hooks/i18n";
import type { Entry, EntryId, Group } from "../lib/client";
import { byMonth, type Section, sectionsOf, type Sort } from "../lib/ledger";
import { type GroupUrl, groupUrl, withoutOverlay } from "../lib/urls";
import { type Edge, LedgerRow, type RowActions } from "./LedgerRow";
import { EFFECT, PAYER, QUIET, SPLIT } from "./looks";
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
    <th scope="col" aria-sort={direction} className={`group/head ${className}`}>
      <button
        type="button"
        onClick={() => onSort(nextSort(sort, column))}
        className={`inline-flex min-h-8 items-center gap-1 hover:text-ink ${column === "amount" ? "flex-row-reverse" : ""} ${direction ? "text-ink" : ""}`}
      >
        {children}
        <svg
          viewBox="0 0 8 8"
          className={`size-2 flex-none ${direction ? "" : "opacity-0 group-hover/head:opacity-100"} ${direction === "ascending" ? "rotate-180" : ""}`}
          fill="currentColor"
          aria-hidden="true"
        >
          <path d="M4 7 .5 1.5h7Z" />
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
  // With `group-hover/table` the browser would look at every row again as soon as the mouse enters the table.
  return (
    <input
      ref={ref}
      type="checkbox"
      aria-label={t("selectAll")}
      checked={count > 0 && picked === count}
      onChange={onToggle}
      className={`check mx-auto size-5 indeterminate:border-ink indeterminate:bg-ink indeterminate:before:h-0.5 indeterminate:before:w-2.5 indeterminate:before:bg-ground ${QUIET} group-has-[>:hover]/table:opacity-100`}
    />
  );
}

function MonthHead({ group, block }: { group: Group; block: Section }) {
  "use memo";
  const t = useT(messages);
  const format = useFormat();
  const total = format.money(block.total, group.currency);
  return (
    <tr className="text-meta text-muted [&>*]:h-9 [&>*]:pb-1.5 [&>*]:align-bottom">
      <td />
      <th scope="rowgroup" colSpan={3} className="text-left font-normal">
        {format.date(`${block.month}-01`, "month")}
      </th>
      <td className={SPLIT} />
      <td className="text-right whitespace-nowrap figures">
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
    <button ref={ref} type="button" onClick={onMore} className="word">
      {t("showMore")}
    </button>
  );
}

/** Longer amounts make their columns wider, and in a narrow list usual ones leave more to the title. The list then counts as narrower by just that, and so has fewer columns. */
export function LedgerFrame({
  group,
  entries,
  children,
}: {
  group: Group;
  entries: Entry[];
  children: ReactNode;
}) {
  "use memo";
  const { money } = useFormat();
  const totals = byMonth(entries).map(({ total }) => total);
  const { room, own, narrow } = moneyRoom(entries, totals, group, money);
  const rooms = {
    "--room": `${room}rem`,
    "--own": `${own}rem`,
    "--narrow": `${narrow}rem`,
  };
  return (
    <div
      data-ledger
      style={rooms as CSSProperties}
      className="@container/ledger relative pr-[calc(var(--room)*2)]"
    >
      <div className="-mr-[calc(var(--room)*2)]">{children}</div>
    </div>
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
  const sections = sectionsOf(entries, sort, limit);
  const isDated = sort.endsWith("date");
  const edgeOf = ({ month, entries: list }: Section, at: number): Edge => {
    if (at === 0) return month ? "day" : "none";
    return month && list[at]!.date === list[at - 1]!.date ? "entry" : "day";
  };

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
    <div className="-mx-(--gutter)">
      <table
        ref={table}
        data-testid="ledger-root"
        data-picking={picked.length > 0 || undefined}
        className="group/table w-full table-fixed border-separate [border-spacing:0]"
      >
        <caption className="sr-only">
          {t("ledger", { group: group.name })}
        </caption>
        <thead className="@min-[32rem]/ledger:sticky top-(--ledger-top) z-10 text-meta text-muted">
          <tr className="[&>th]:h-9 [&>th]:bg-ground [&>th]:p-0 [&>th]:font-normal [&>th:not(:first-child,:last-child)]:border-b-2 [&>th:not(:first-child,:last-child)]:border-ink">
            <th scope="col" className="w-(--gutter)">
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
              className={`${isDated ? "w-16" : "w-24"} text-left`}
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
              className="w-8 text-left @min-[42rem]/ledger:w-34"
            >
              <span className="@min-[42rem]/ledger:hidden">
                <Icon name="friends" size={16} />
              </span>
              <span className={PAYER}>{t("payer")}</span>
            </SortHead>
            <th scope="col" className={`${SPLIT} w-24 text-left`}>
              {t("colSplit")}
            </th>
            <SortHead
              column="amount"
              sort={sort}
              onSort={onSort}
              className="w-(--narrow) text-right @min-[42rem]/ledger:w-[calc(7rem+var(--room))] @min-[48rem]/ledger:w-[calc(7rem+var(--room)+var(--own))]"
            >
              {t("colAmount")}
            </SortHead>
            <th
              scope="col"
              className={`${EFFECT} w-(--narrow) text-right whitespace-nowrap @min-[42rem]/ledger:w-[calc(7rem+var(--room))]`}
            >
              {t("colEffect")}
            </th>
            <th scope="col" className="w-(--gutter)">
              <span className="sr-only">{t("colActions")}</span>
            </th>
          </tr>
        </thead>
        {/* The line for a new expense stands here. It is outside, because it stays when the table goes. */}
        <tbody aria-hidden="true">
          <tr>
            <td className="h-12 p-0" />
          </tr>
        </tbody>
        {sections.map((block) => (
          <tbody key={block.month ?? "all"}>
            {block.month && <MonthHead group={group} block={block} />}
            {block.entries.map((entry, at) => (
              <LedgerRow
                key={entry.id}
                group={ofRows}
                entry={entry}
                isDated={isDated}
                edge={edgeOf(block, at)}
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
  );
});
