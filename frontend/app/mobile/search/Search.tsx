"use client";

import dynamic from "next/dynamic";
import {
  type RefObject,
  useDeferredValue,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";

import { Button } from "../../components/Button";
import { Chip } from "../../components/Chip";
import { EmptyState } from "../../components/EmptyState";
import { Icon } from "../../components/Icon";
import { IconButton } from "../../components/IconButton";
import { useFormat, useT } from "../../hooks/i18n";
import { announce } from "../../lib/announce";
import type { Entry, Group } from "../../lib/client";
import { categories, common, kinds } from "../../lib/i18n/messages";
import {
  filterEntries,
  type Filters,
  sortEntries,
  totals,
} from "../../lib/ledger";
import { moveOverlay } from "../../lib/navigate";
import { type GroupUrl, groupUrl } from "../../lib/urls";
import { messages } from "./messages";
import { EntryList } from "../group/EntryList";
import { filtersOf, flip } from "../../lib/filters";
import { countFilters } from "../group/list";
import { sortOf } from "./choices";

const FilterSheet = dynamic(
  () => import("./FilterSheet").then((module) => module.FilterSheet),
  { ssr: false },
);

/** The address follows a moment later; browsers limit how often it may change. */
const URL_AFTER_MS = 300;
const SAY_AFTER_MS = 500;

/** What is set in the sheet, each with its own way out. One row, which moves sideways. */
function ActiveFilters({
  group,
  filters,
  opener,
  onChange,
}: {
  group: Group;
  filters: Filters;
  /** Takes the focus when the last filter is gone. */
  opener: RefObject<HTMLButtonElement | null>;
  onChange: (without: Partial<Filters>) => void;
}) {
  const t = useT(messages);
  const c = useT(common);
  const category = useT(categories);
  const kind = useT(kinds);
  const format = useFormat();
  const list = useRef<HTMLUListElement>(null);
  const { cat = [], by, from, to, kind: chosen = [] } = filters;
  const payer = group.members.find(({ id }) => id === by);

  const parts: { name: string; without: Partial<Filters> }[] = [
    ...cat.map((id) => ({
      name: category(id),
      without: { cat: flip(cat, id) },
    })),
    ...(payer
      ? [
          {
            name: `${t("payer")}: ${payer.id === group.me ? c("you") : payer.name}`,
            without: { by: undefined },
          },
        ]
      : []),
    ...(from
      ? [
          {
            name: `${t("from")}: ${format.date(from)}`,
            without: { from: undefined },
          },
        ]
      : []),
    ...(to
      ? [{ name: `${t("to")}: ${format.date(to)}`, without: { to: undefined } }]
      : []),
    ...chosen.map((id) => ({
      name: kind(id),
      without: { kind: flip(chosen, id) },
    })),
  ];
  return (
    <ul
      ref={list}
      tabIndex={-1}
      aria-label={t("filter")}
      className="-mx-4 flex gap-2 overflow-x-auto px-4 pt-1 outline-none [scrollbar-width:none] md:-mx-6 md:px-6"
    >
      {parts.map(({ name, without }) => (
        <li key={name} className="flex-none">
          <Chip
            set
            removeLabel={t("removeFilter", { name })}
            onRemove={() => {
              onChange(without);
              const next = parts.length > 1 ? list : opener;
              next.current?.focus({ preventScroll: true });
            }}
          >
            {name}
          </Chip>
        </li>
      ))}
    </ul>
  );
}

/** The list, reduced to what somebody looks for. */
export function Search({
  group,
  entries,
  complete,
  url,
  isAsked,
  onClose,
}: {
  group: Group;
  entries: Entry[];
  complete: boolean;
  /** Without an entry or editor on top. */
  url: GroupUrl;
  /** Somebody pressed the button, so the field gets the focus. */
  isAsked: boolean;
  onClose: () => void;
}) {
  "use memo";
  const t = useT(messages);
  const c = useT(common);
  const category = useT(categories);
  const format = useFormat();
  const [text, setText] = useState(url.q ?? "");
  // The letter appears at once, the list right after it.
  const query = useDeferredValue(text);
  const field = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const [isFiltering, setIsFiltering] = useState(false);
  const filters = filtersOf({ ...url, q: query });
  const sort = sortOf(url.sort);
  const found = sortEntries(
    filterEntries(entries, filters, group, category),
    sort,
    group,
  );
  const count = countFilters(filters);
  const hasFilter = Boolean(filters.q) || count > 0;

  const follow = useEffectEvent(() => {
    if ((url.q ?? "") !== text) moveOverlay(groupUrl({ ...url, q: text }));
  });
  useEffect(() => {
    const timer = setTimeout(follow, URL_AFTER_MS);
    return () => clearTimeout(timer);
  }, [text]);

  const change = (next: Partial<Filters>) =>
    moveOverlay(groupUrl({ ...url, q: text, ...next }));

  const sum = totals(found, group.me);
  const isEmpty = hasFilter && complete && found.length === 0;
  const nothing = filters.q
    ? t("nothing", { query: filters.q })
    : t("nothingFiltered");
  const result = !complete
    ? t("searching")
    : t("result", {
        count: found.length,
        total: format.money(sum.spent, group.currency),
        share: format.money(sum.share, group.currency),
      });
  const message = isEmpty ? nothing : result;
  useEffect(() => {
    if (!hasFilter) return;
    const timer = setTimeout(() => announce(message), SAY_AFTER_MS);
    return () => clearTimeout(timer);
  }, [message, hasFilter]);

  return (
    <>
      <h1 className="sr-only">
        {t("search")}: {group.name}
      </h1>
      <div
        role="search"
        className="sticky top-0 z-10 -mx-4 flex min-h-14 items-center gap-1 bg-background px-1 py-1.5 pt-[max(0.375rem,env(safe-area-inset-top))] md:-mx-6 md:px-3"
      >
        <IconButton icon="back" label={c("back")} onClick={onClose} />
        <div className="relative min-w-0 flex-1">
          <span className="pointer-events-none absolute inset-y-0 left-3 grid place-items-center text-muted-foreground">
            <Icon name="search" />
          </span>
          <input
            ref={field}
            // eslint-disable-next-line jsx-a11y/no-autofocus
            autoFocus={isAsked}
            type="search"
            name="q"
            value={text}
            aria-label={t("search")}
            placeholder={t("searchHint")}
            autoComplete="off"
            enterKeyHint="search"
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.currentTarget.blur();
              if (event.key !== "Escape") return;
              event.preventDefault();
              if (text) setText("");
              else onClose();
            }}
            className="field min-h-11 py-1.5 pr-2 pl-10"
          />
        </div>
        <span className="relative">
          <IconButton
            ref={opener}
            icon="filter"
            label={count > 0 ? t("filterOn", { count }) : t("filter")}
            aria-haspopup="dialog"
            onClick={() => setIsFiltering(true)}
          />
          {count > 0 && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-1.5 right-1.5 size-3 rounded-full border-2 border-background bg-foreground"
            />
          )}
        </span>
      </div>
      {count > 0 && (
        <ActiveFilters
          group={group}
          filters={filters}
          opener={opener}
          onChange={change}
        />
      )}
      <p className="mb-2 flex min-h-9 items-center text-small text-muted-foreground tabular-nums">
        {hasFilter && !isEmpty && result}
      </p>
      {isEmpty ? (
        <EmptyState title={nothing}>
          <Button
            onClick={() => {
              setText("");
              moveOverlay(groupUrl({ g: url.g }));
              field.current?.focus();
            }}
          >
            {t("clear")}
          </Button>
        </EmptyState>
      ) : (
        <EntryList
          key={JSON.stringify(filters) + sort}
          group={group}
          entries={found}
          sort={sort}
          complete={complete}
          hrefOf={(e) => groupUrl({ ...url, q: query, e })}
        />
      )}
      {isFiltering && (
        <FilterSheet
          group={group}
          entries={entries}
          filters={filters}
          sort={sort}
          count={found.length}
          onChange={({ sort: order, ...change }) =>
            moveOverlay(
              groupUrl({
                ...url,
                q: text,
                ...change,
                ...(order && { sort: order === "-date" ? undefined : order }),
              }),
            )
          }
          onClose={() => setIsFiltering(false)}
        />
      )}
    </>
  );
}
