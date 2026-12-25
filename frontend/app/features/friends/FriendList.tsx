"use client";

import dynamic from "next/dynamic";
import { useState } from "react";

import { AppLink } from "../../components/AppLink";
import { Avatar } from "../../components/Avatar";
import { BalanceText } from "../../components/BalanceText";
import { Button } from "../../components/Button";
import { EmptyState } from "../../components/EmptyState";
import { ErrorBlock } from "../../components/ErrorBlock";
import { SkeletonRows } from "../../components/SkeletonRows";
import { useAppState, useHome } from "../../hooks/data";
import { useFormat, useT } from "../../hooks/i18n";
import { common } from "../../lib/i18n/messages";
import { type Person, people } from "../../lib/people";
import { friendUrl } from "../../lib/urls";
import { messages } from "./messages";
import { findPeople, sharedGroups } from "./shared";

const AddFriendDialog = dynamic(
  () => import("./AddFriendDialog").then((module) => module.AddFriendDialog),
  { ssr: false },
);

const TextField = dynamic(
  () => import("../../components/TextField").then((module) => module.TextField),
  { ssr: false },
);

/** Fewer than this fit on a screen, so nobody has to search. */
const SEARCH_FROM = 9;

function Row({ person, isSelected }: { person: Person; isSelected: boolean }) {
  const c = useT(common);
  const format = useFormat();
  const groups = useAppState((state) => state.groups);
  const names = [
    ...new Set(
      sharedGroups(Object.values(groups), person).map(
        ({ group }) => group.name,
      ),
    ),
  ];
  const balances = Object.entries(person.balances);
  return (
    <li className="relative">
      <AppLink
        href={friendUrl(person.key)}
        aria-current={isSelected || undefined}
        className={`-mx-4 flex min-h-16 flex-wrap items-center gap-x-3 gap-y-0.5 px-4 py-2.5 -outline-offset-2 hover:bg-muted focus-visible:-outline-offset-2 compact:min-h-13 compact:py-1.5 ${isSelected ? "bg-muted shadow-[inset_3px_0_0_var(--foreground)]" : ""}`}
      >
        <Avatar name={person.name} emoji={person.emoji} color={person.color} />
        <span className="min-w-0 flex-[1_1_6rem]">
          <span className="block truncate text-row">{person.name}</span>
          <span className="block text-small text-muted-foreground wrap-anywhere">
            {format.list(names)}
            {!person.account && ` · ${c("noAccount")}`}
          </span>
        </span>
        <span className="ml-auto flex flex-col items-end text-right">
          {balances.length === 0 && (
            <BalanceText amount={0} currency="EUR" name={person.name} />
          )}
          {balances.map(([currency, amount]) => (
            <BalanceText key={currency} amount={amount} currency={currency} />
          ))}
        </span>
      </AppLink>
    </li>
  );
}

/** Everybody I share a group with. The page around it brings the title. */
export function FriendList({ selected }: { selected?: string }) {
  const t = useT(messages);
  const c = useT(common);
  const { status, retry } = useHome();
  const groups = useAppState((state) => state.groups);
  const hidden = useAppState((state) => state.profile?.hidden);
  const [query, setQuery] = useState("");
  const [isAdding, setIsAdding] = useState(false);

  if (status === "failed") {
    return <ErrorBlock title={c("loadFailed")} onRetry={retry} />;
  }
  if (status === "loading") {
    return (
      <div className="mt-11 rounded-card bg-card px-4 card-lift">
        <SkeletonRows rows={4} />
      </div>
    );
  }

  const all = people(Object.values(groups), hidden ?? []);
  const found = findPeople(all, query);
  const dialog = isAdding && (
    <AddFriendDialog onClose={() => setIsAdding(false)} />
  );
  if (all.length === 0) {
    return (
      <>
        <EmptyState mark="👋" title={t("emptyTitle")} body={t("emptyBody")}>
          <Button
            variant="primary"
            icon="plus"
            onClick={() => setIsAdding(true)}
          >
            {t("add")}
          </Button>
        </EmptyState>
        {dialog}
      </>
    );
  }
  return (
    <>
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3">
        <p className="text-label text-muted-foreground">
          {t("people", { count: all.length })}
        </p>
        <Button
          variant="quiet"
          icon="plus"
          className="-mr-3"
          onClick={() => setIsAdding(true)}
        >
          {t("add")}
        </Button>
      </div>
      {all.length >= SEARCH_FROM && (
        <div className="mb-3 min-h-13">
          <TextField
            type="search"
            name="friend"
            label={t("find")}
            hideLabel
            placeholder={t("find")}
            value={query}
            onChange={setQuery}
          />
        </div>
      )}
      {found.length > 0 ? (
        <ul className="divide-y overflow-hidden rounded-card bg-card px-4 card-lift">
          {found.map((person) => (
            <Row
              key={person.key}
              person={person}
              isSelected={person.key === selected}
            />
          ))}
        </ul>
      ) : (
        <p role="status" className="py-8 text-center text-body">
          {t("nobody", { query })}
        </p>
      )}
      {dialog}
    </>
  );
}
