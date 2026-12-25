"use client";

import dynamic from "next/dynamic";
import { useState } from "react";

import { AppLink } from "../components/AppLink";
import { GroupMark } from "../components/GroupMark";
import { Menu } from "../components/Menu";
import { useAppState, useSync } from "../hooks/data";
import { useFormat, useT } from "../hooks/i18n";
import { usePrefs } from "../hooks/prefs";
import { useGroupUrl } from "../hooks/screen";
import type { Group } from "../lib/client";
import { balanceOf } from "../lib/balances";
import { sortGroups } from "../lib/groupList";
import { common } from "../lib/i18n/messages";
import { setPrefs } from "../lib/prefs";
import { groupUrl, settingsUrl } from "../lib/urls";
import { Me } from "./Me";
import { messages } from "./messages";
import { PLACES, useCurrent, Word, CURRENT, ITEM } from "./places";

const SignOutDialog = dynamic(
  () =>
    import("../components/SignOutDialog").then(
      (module) => module.SignOutDialog,
    ),
  { ssr: false },
);

function GroupLink({ group, current }: { group: Group; current: boolean }) {
  const t = useT(messages);
  const c = useT(common);
  const format = useFormat();
  const balance = balanceOf(group, group.me);
  const amount = format.money(Math.abs(balance), group.currency);
  const spoken =
    balance === 0
      ? c("settled")
      : c(balance > 0 ? "youGetBack" : "youOwe", { amount });
  return (
    <li>
      <AppLink
        href={groupUrl({ g: group.id })}
        aria-current={current ? "page" : undefined}
        title={group.name}
        className={`relative ${ITEM} nav-full:px-2 ${current ? CURRENT : ""}`}
      >
        <GroupMark group={group} size={36} />
        <span className="w-full min-w-0 nav-full:flex-1">
          <span className="block truncate">{group.name}</span>
          {balance !== 0 && (
            <span
              aria-hidden="true"
              className={`hidden text-small font-normal tabular-nums nav-full:block ${balance > 0 ? "text-positive" : "text-negative"}`}
            >
              {format.money(balance, group.currency, true)}
            </span>
          )}
        </span>
        {group.unread > 0 && (
          <span className="absolute top-1.5 right-3 size-2.5 rounded-full border-2 border-background bg-foreground nav-full:static nav-full:flex-none nav-full:border-0 nav-full:size-2">
            <span className="sr-only">{t("unread")}</span>
          </span>
        )}
        <span className="sr-only">{spoken}</span>
      </AppLink>
    </li>
  );
}

export function GroupLinks() {
  const groups = useAppState((state) => state.groups);
  const open = useGroupUrl()?.g;
  const { active } = sortGroups(Object.values(groups));
  return (
    <ul className="space-y-0.5">
      {active.map((group) => (
        <GroupLink key={group.id} group={group} current={group.id === open} />
      ))}
    </ul>
  );
}

const THEMES = [
  ["system", "themeSystem"],
  ["light", "themeLight"],
  ["dark", "themeDark"],
] as const;

export function Account() {
  const t = useT(messages);
  const { theme } = usePrefs();
  const { mode } = useSync();
  const name = useAppState((state) => state.profile?.name);
  const [leaving, setLeaving] = useState(false);
  const current = useCurrent(PLACES.you);
  return (
    <div className="flex flex-none flex-col items-center gap-1 border-t px-2 py-2 nav-full:flex-row">
      <AppLink
        href={settingsUrl()}
        aria-current={current}
        className={`${ITEM} min-w-0 nav-full:flex-1 nav-full:px-2 ${current ? CURRENT : ""}`}
      >
        <Me size={28} />
        <span className="w-full min-w-0 truncate nav-full:flex-1">
          {name ?? <Word of="you" />}
        </span>
        <span className="sr-only">
          <Word of="settings" />
        </span>
      </AppLink>
      <Menu
        label={t("account")}
        items={[
          { label: t("settings"), icon: "you", href: settingsUrl() },
          ...THEMES.map(([value, key]) => ({
            label: t(key),
            icon: value === theme ? ("check" as const) : undefined,
            onSelect: () => setPrefs({ theme: value }),
          })),
          ...(mode === "cloud"
            ? [
                {
                  label: t("signOut"),
                  icon: "back" as const,
                  onSelect: () => setLeaving(true),
                },
              ]
            : []),
        ]}
      />
      {leaving && <SignOutDialog onClose={() => setLeaving(false)} />}
    </div>
  );
}
