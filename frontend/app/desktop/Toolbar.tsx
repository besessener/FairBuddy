"use client";

import { type RefObject, useEffect, useEffectEvent, useState } from "react";

import { ChoiceGroup } from "../components/ChoiceGroup";
import { Chip } from "../components/Chip";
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
import { type Filters, type Sort, totals } from "../lib/ledger";
import { setPrefs } from "../lib/prefs";
import { SMALL_BUTTON } from "./looks";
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

/** The address follows a moment later, so that typing stays smooth. */
function Search({
  value,
  onChange,
  ref,
}: {
  value: string;
  onChange: (value: string) => void;
  ref: RefObject<HTMLInputElement | null>;
}) {
  const t = useT(messages);
  const [typed, setTyped] = useState({ sent: value, text: value });
  if (typed.sent !== value) setTyped({ sent: value, text: value });
  const send = (text: string) => {
    setTyped({ sent: text, text });
    onChange(text);
  };
  const onPause = useEffectEvent(send);
  const { text } = typed;
  useEffect(() => {
    if (text === value) return;
    const timer = setTimeout(() => onPause(text), 150);
    return () => clearTimeout(timer);
  }, [text, value]);

  return (
    <div className="relative min-w-36 flex-1">
      <span className="pointer-events-none absolute inset-y-0 left-2.5 grid place-items-center text-muted-foreground">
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
        onKeyDown={(event) => {
          if (event.key !== "Escape" || !text) return;
          event.preventDefault();
          event.stopPropagation();
          send("");
        }}
        className="h-9 w-full rounded-control border border-control-border bg-card pr-2 pl-8.5 text-small pointer-coarse:h-11"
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
      {payersIn(group, entries).map(({ id, name }) => (
        <Choice
          key={id}
          type="radio"
          name="by"
          checked={filters.by === id}
          onChange={() => onFilter({ by: id })}
        >
          {id === group.me ? c("you") : name}
        </Choice>
      ))}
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
      <div className="mt-2 grid gap-2 border-t p-2 pt-3">
        {(["from", "to"] as const).map((edge) => (
          <label key={edge} className="flex items-center gap-2 text-small">
            <span className="w-10 flex-none">{t(edge)}</span>
            <input
              type="date"
              value={filters[edge] ?? ""}
              onChange={(event) =>
                onFilter({ [edge]: event.target.value || undefined })
              }
              className="h-9 min-w-0 flex-1 rounded-control border border-control-border bg-card px-2 text-small pointer-coarse:h-11"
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
        <legend className="px-2 pt-1 pb-1 text-label text-muted-foreground">
          {t("kind")}
        </legend>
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
      <div className="mt-2 space-y-4 border-t p-2 pt-3">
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
        <ChoiceGroup
          legend={t("density")}
          look="segments"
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
            className="flex min-h-9 items-center gap-2.5 rounded-control px-2 text-left text-small hover:bg-muted pointer-coarse:min-h-11"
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
  rows,
  complete,
  filters,
  onFilter,
}: {
  group: Group;
  rows: Entry[];
  complete: boolean;
  filters: Filters;
  onFilter: Change;
}) {
  const t = useT(messages);
  const format = useFormat();
  const parts = useFilterParts(group, filters);
  const sum = totals(rows, group.me);
  const result = t("result", {
    count: rows.length,
    total: format.money(sum.spent, group.currency),
    share: format.money(sum.share, group.currency),
  });
  useEffect(() => {
    const timer = setTimeout(() => announce(result), 500);
    return () => clearTimeout(timer);
  }, [result]);

  return (
    <div className="flex flex-wrap items-center gap-2 pb-3">
      {parts.map(({ name, without }) => (
        <Chip
          key={name}
          set
          onRemove={() => onFilter(without)}
          removeLabel={t("removeFilter", { name })}
        >
          {name}
        </Chip>
      ))}
      {parts.length > 1 && (
        <button
          type="button"
          onClick={() => onFilter(NO_FILTERS)}
          className="min-h-9 px-2 text-small font-semibold underline underline-offset-4"
        >
          {t("clearAll")}
        </button>
      )}
      <p className="ml-auto text-small text-muted-foreground tabular-nums">
        {complete ? result : t("searching")}
      </p>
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
  search,
}: {
  group: Group;
  entries: Entry[];
  filters: Filters;
  onFilter: Change;
  sort: Sort;
  onSort: (sort: Sort) => void;
  onExport: () => void;
  search: RefObject<HTMLInputElement | null>;
}) {
  const t = useT(messages);
  return (
    <div
      role="search"
      aria-label={t("filters")}
      className="flex min-h-14 flex-wrap items-center gap-2 py-2"
    >
      <Search
        ref={search}
        value={filters.q ?? ""}
        onChange={(q) => onFilter({ q: q || undefined })}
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
    <div className="flex min-h-14 flex-wrap items-center gap-2 py-2">
      <p className="min-w-0 flex-1 truncate text-row">{text}</p>
      {actions.map(({ label, icon, isShort, onClick }) => (
        <button
          key={label}
          type="button"
          title={label}
          onClick={onClick}
          className={`button ${SMALL_BUTTON} min-h-9`}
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
