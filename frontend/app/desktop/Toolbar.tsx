"use client";

import {
  type RefObject,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";

import { Avatar } from "../components/Avatar";
import { ChoiceGroup } from "../components/ChoiceGroup";
import { Icon } from "../components/Icon";
import { SelectField } from "../components/SelectField";
import { useFormat, useT } from "../hooks/i18n";
import { usePrefs } from "../hooks/prefs";
import { announce } from "../lib/announce";
import type { Category, Entry, EntryKind, Group } from "../lib/client";
import { todayLocal } from "../lib/clock";
import { CATEGORIES } from "../lib/domain/limits";
import {
  categories,
  CATEGORY_EMOJI,
  common,
  kinds,
} from "../lib/i18n/messages";
import { totals } from "../lib/find";
import type { Filters, Sort } from "../lib/ledger";
import { setPrefs } from "../lib/prefs";
import { LINE_FIELD, SMALL } from "./looks";
import { useFilterParts } from "./filterParts";
import { messages } from "./messages";
import { Choice, Popover } from "./Popover";
import { flip, payersIn } from "../lib/filters";
import { NO_FILTERS, periodOf, periods, sortOf } from "./view";

const KINDS: EntryKind[] = ["expense", "refund", "payment"];
const PERIODS = ["any", "thisMonth", "lastMonth", "thisYear"] as const;
const SORTS = [
  { value: "-date", key: "newest" },
  { value: "date", key: "oldest" },
  { value: "-amount", key: "highest" },
  { value: "amount", key: "lowest" },
  { value: "title", key: "byTitle" },
  { value: "payer", key: "byPayer" },
] as const;

type Change = (change: Partial<Filters>) => void;
/** Where to go from the search: to the first row, or into the entry if it is the only one. */
type Wish = "first" | "only";

/** The address follows a moment later, so that typing stays smooth. */
function Search({
  value,
  onChange,
  onResults,
  ref,
}: {
  value: string;
  onChange: (value: string) => void;
  onResults: (wish: Wish) => void;
  ref: RefObject<HTMLInputElement | null>;
}) {
  const t = useT(messages);
  const [typed, setTyped] = useState({ value, sent: value, text: value });
  if (typed.value !== value) {
    // What comes from here must not take away what has been typed since. Anything else, such as a removed filter, does.
    const isOwn = typed.sent === value;
    setTyped({ value, sent: value, text: isOwn ? typed.text : value });
  }
  const send = (text: string) => {
    setTyped({ ...typed, sent: text, text });
    onChange(text);
  };
  const onPause = useEffectEvent(send);
  const { text, sent } = typed;
  useEffect(() => {
    if (text === sent) return;
    const timer = setTimeout(() => onPause(text), 150);
    return () => clearTimeout(timer);
  }, [text, sent]);

  const wish = useRef<Wish | null>(null);
  const goOn = useEffectEvent(() => {
    if (wish.current && text === value) onResults(wish.current);
    wish.current = null;
  });
  // Once the list shows what was typed.
  useEffect(() => goOn(), [value]);

  return (
    <div className="relative min-w-32 flex-1">
      <span className="pointer-events-none absolute inset-y-0 left-0 grid place-items-center text-muted">
        <Icon name="search" size={16} />
      </span>
      <input
        ref={ref}
        type="search"
        name="q"
        value={text}
        aria-label={t("search")}
        aria-keyshortcuts="/"
        title={`${t("search")} (/)`}
        placeholder={t("searchLabel")}
        autoComplete="off"
        onChange={(event) => setTyped({ ...typed, text: event.target.value })}
        // Later, it could get in the way of a page that is about to open.
        onBlur={() => text !== sent && send(text)}
        onKeyDown={(event) => {
          const { key } = event;
          if (event.nativeEvent.isComposing) return;
          if (key === "ArrowDown" || (key === "Enter" && text)) {
            const next = key === "Enter" ? "only" : "first";
            if (text === value) onResults(next);
            else {
              wish.current = next;
              send(text);
            }
          } else if (key === "Escape") {
            if (text) send("");
            else event.currentTarget.blur();
          } else return;
          event.preventDefault();
          event.stopPropagation();
        }}
        className={`${LINE_FIELD} h-9 pr-2 pl-6 pointer-coarse:h-11`}
      />
    </div>
  );
}

function CategoryFilter({
  filters,
  onFilter,
}: {
  filters: Filters;
  onFilter: Change;
}) {
  const t = useT(messages);
  const category = useT(categories);
  return (
    <Popover label={t("category")} set={Boolean(filters.cat)}>
      {CATEGORIES.map((id) => (
        <Choice
          key={id}
          type="checkbox"
          name="cat"
          checked={filters.cat?.includes(id) ?? false}
          onChange={() => onFilter({ cat: flip<Category>(filters.cat, id) })}
        >
          <span aria-hidden="true">{CATEGORY_EMOJI[id]}</span>
          {category(id)}
        </Choice>
      ))}
    </Popover>
  );
}

function PayerFilter({
  group,
  entries,
  filters,
  onFilter,
}: {
  group: Group;
  entries: Entry[];
  filters: Filters;
  onFilter: Change;
}) {
  const t = useT(messages);
  const c = useT(common);
  return (
    <Popover label={t("payer")} set={Boolean(filters.by)}>
      <Choice
        type="radio"
        name="by"
        checked={!filters.by}
        onChange={() => onFilter({ by: undefined })}
      >
        {t("anyone")}
      </Choice>
      {payersIn(group, entries).map((member) => {
        const { id, name } = member;
        return (
          <Choice
            key={id}
            type="radio"
            name="by"
            checked={filters.by === id}
            onChange={() => onFilter({ by: id })}
          >
            <Avatar {...member} size={18} />
            {id === group.me ? c("you") : name}
          </Choice>
        );
      })}
    </Popover>
  );
}

function DateFilter({
  filters,
  onFilter,
}: {
  filters: Filters;
  onFilter: Change;
}) {
  const t = useT(messages);
  const today = todayLocal();
  const current = periodOf(filters, today);
  return (
    <Popover label={t("date")} set={Boolean(filters.from || filters.to)}>
      {PERIODS.map((period) => (
        <Choice
          key={period}
          type="radio"
          name="period"
          checked={current === period}
          onChange={() =>
            onFilter(
              period === "any"
                ? { from: undefined, to: undefined }
                : periods(today)[period],
            )
          }
        >
          {t(period)}
        </Choice>
      ))}
      <div className="mt-2 grid gap-2 border-t px-4 pt-3 pb-1">
        {(["from", "to"] as const).map((edge) => (
          <label key={edge} className="flex items-center gap-2 text-meta">
            <span className="w-10 flex-none">{t(edge)}</span>
            <input
              type="date"
              value={filters[edge] ?? ""}
              onChange={(event) =>
                onFilter({ [edge]: event.target.value || undefined })
              }
              className="field min-h-9 min-w-0 flex-1 px-2 py-1 pointer-coarse:min-h-11"
            />
          </label>
        ))}
      </div>
    </Popover>
  );
}

function ViewOptions({
  filters,
  onFilter,
  sort,
  onSort,
  onExport,
}: {
  filters: Filters;
  onFilter: Change;
  sort: Sort;
  onSort: (sort: Sort) => void;
  onExport: () => void;
}) {
  const t = useT(messages);
  const kind = useT(kinds);
  const { density } = usePrefs();
  const known = SORTS.some(({ value }) => value === sort);
  return (
    <Popover label={t("view")} set={Boolean(filters.kind)}>
      <fieldset>
        <legend className="px-4 py-1 text-meta text-muted">{t("kind")}</legend>
        {KINDS.map((id) => (
          <Choice
            key={id}
            type="checkbox"
            name="kind"
            checked={filters.kind?.includes(id) ?? false}
            onChange={() => onFilter({ kind: flip(filters.kind, id) })}
          >
            {kind(id)}
          </Choice>
        ))}
      </fieldset>
      <div className="mt-2 stack-3 border-t px-4 pt-3">
        <div className="values">
          <SelectField
            label={t("sort")}
            name="sort"
            value={sort}
            onChange={(value) => onSort(sortOf(value))}
            options={[
              ...SORTS.map(({ value, key }) => ({ value, label: t(key) })),
              // The headers can also turn these two around.
              ...(known ? [] : [{ value: sort, label: "–" }]),
            ]}
          />
        </div>
        <ChoiceGroup
          legend={
            <span className="font-normal text-muted">{t("density")}</span>
          }
          look="words"
          value={density}
          onChange={(value) =>
            setPrefs({ density: value === "compact" ? value : "comfortable" })
          }
          options={(["comfortable", "compact"] as const).map((value) => ({
            value,
            label: t(value),
          }))}
        />
      </div>
      <div className="mt-2 grid border-t pt-2">
        {(
          [
            ["exportCsv", "download", onExport],
            ["print", "note", () => print()],
          ] as const
        ).map(([key, icon, onClick]) => (
          <button
            key={key}
            type="button"
            onClick={onClick}
            className="flex min-h-9 items-center gap-3 px-4 text-left hover:bg-wash pointer-coarse:min-h-11"
          >
            <Icon name={icon} size={16} />
            {t(key)}
          </button>
        ))}
      </div>
    </Popover>
  );
}

/** What is filtered, each part with its own way out, and what that adds up to. */
export function Active({
  group,
  filters,
  onFilter,
  result,
}: {
  group: Group;
  filters: Filters;
  onFilter: Change;
  result: string;
}) {
  const t = useT(messages);
  const parts = useFilterParts(group, filters);

  return (
    <div className="flex flex-wrap items-center gap-x-5 pb-1">
      {parts.map(({ name, without }) => (
        <button
          key={name}
          type="button"
          aria-label={t("removeFilter", { name })}
          title={t("removeFilter", { name })}
          onClick={() => onFilter(without)}
          className={`word word-icon ${SMALL}`}
        >
          {name}
          <Icon name="close" size={16} />
        </button>
      ))}
      {parts.length > 1 && (
        <button
          type="button"
          onClick={() => onFilter(NO_FILTERS)}
          className={`word ${SMALL}`}
        >
          {t("clearAll")}
        </button>
      )}
      <p className="ml-auto text-meta text-muted figures">{result}</p>
    </div>
  );
}

export function Toolbar({
  group,
  entries,
  filters,
  onFilter,
  sort,
  onSort,
  onExport,
  onResults,
  search,
}: {
  group: Group;
  entries: Entry[];
  filters: Filters;
  onFilter: Change;
  sort: Sort;
  onSort: (sort: Sort) => void;
  onExport: () => void;
  onResults: (wish: Wish) => void;
  search: RefObject<HTMLInputElement | null>;
}) {
  const t = useT(messages);
  return (
    <div
      role="search"
      aria-label={t("filters")}
      className="flex min-h-12 flex-wrap items-center gap-x-4 @min-[44rem]/main:gap-x-6"
    >
      <Search
        ref={search}
        value={filters.q ?? ""}
        onChange={(q) => onFilter({ q: q || undefined })}
        onResults={onResults}
      />
      <CategoryFilter filters={filters} onFilter={onFilter} />
      <PayerFilter
        group={group}
        entries={entries}
        filters={filters}
        onFilter={onFilter}
      />
      <DateFilter filters={filters} onFilter={onFilter} />
      <ViewOptions
        filters={filters}
        onFilter={onFilter}
        sort={sort}
        onSort={onSort}
        onExport={onExport}
      />
    </div>
  );
}

/** Takes the place of the toolbar while rows are selected. */
export function BulkBar({
  group,
  picked,
  onExport,
  onDelete,
  onClear,
}: {
  group: Group;
  picked: Entry[];
  onExport: () => void;
  onDelete: () => void;
  onClear: () => void;
}) {
  const t = useT(messages);
  const c = useT(common);
  const format = useFormat();
  const text = t("selected", {
    count: picked.length,
    total: format.money(totals(picked, group.me).spent, group.currency),
  });
  useEffect(() => announce(text), [text]);
  const actions = [
    {
      label: t("exportCsv"),
      icon: "download",
      isShort: true,
      onClick: onExport,
    },
    { label: c("delete"), icon: "trash", isShort: false, onClick: onDelete },
    {
      label: t("clearSelection"),
      icon: "close",
      isShort: true,
      onClick: onClear,
    },
  ] as const;
  return (
    <div className="flex min-h-12 flex-wrap items-center gap-x-6">
      <p className="min-w-0 flex-1 truncate font-medium">{text}</p>
      {actions.map(({ label, icon, isShort, onClick }) => (
        <button
          key={label}
          type="button"
          title={label}
          onClick={onClick}
          className={`word word-icon ${SMALL}`}
        >
          <Icon name={icon} size={16} />
          <span
            className={isShort ? "sr-only @min-[39rem]/main:not-sr-only" : ""}
          >
            {label}
          </span>
        </button>
      ))}
    </div>
  );
}
