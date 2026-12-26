"use client";

import { Avatar } from "../../components/Avatar";
import { GroupMark } from "../../components/GroupMark";
import { Icon, type IconName } from "../../components/Icon";
import { useAppState } from "../../hooks/data";
import { useFormat, useLanguage, useT } from "../../hooks/i18n";
import { useGo, useGroupUrl } from "../../hooks/screen";
import type { Group } from "../../lib/client";
import { sortGroups } from "../../lib/groupList";
import { CATEGORY_EMOJI } from "../../lib/i18n/messages";
import { moveOverlay, openOverlay } from "../../lib/navigate";
import { people } from "../../lib/people";
import { setPrefs } from "../../lib/prefs";
import {
  friendUrl,
  groupsUrl,
  groupUrl,
  settingsUrl,
  withoutOverlay,
} from "../../lib/urls";
import { can, run } from "../commands";
import type { Command } from "../keymap";
import { useEntryWords } from "../../features/entry/words/useEntryWords";
import { messages } from "./messages";
import { best } from "./search";
import { type Item, type Section, useAdd } from "./useAdd";

const MANY = 8;
const NOBODY = { members: [], me: "" } as unknown as Group;

function useEntries(text: string): Item[] {
  const go = useGo();
  const format = useFormat();
  const url = useGroupUrl();
  const groups = useAppState((state) => state.groups);
  const stored = useAppState((state) => state.entries);
  const words = useEntryWords(groups[url?.g ?? ""] ?? NOBODY);
  if (!text.trim()) return [];
  const all = Object.entries(stored)
    .flatMap(([groupId, entries]) => {
      const group = groups[groupId];
      if (!group) return [];
      return Object.values(entries)
        .filter((entry) => entry.kind !== "payment" && entry.title)
        .map((entry) => ({ entry, group }));
    })
    .sort(
      (a, b) =>
        Number(b.group.id === url?.g) - Number(a.group.id === url?.g) ||
        (a.entry.date < b.entry.date ? 1 : -1),
    );
  return best(text, all, ({ entry }) => entry.title, MANY).map(
    ({ entry, group }) => {
      const isHere = group.id === url?.g;
      const amount = format.money(entry.baseAmount, group.currency);
      const place = isHere ? words.paidBy(entry) : group.name;
      return {
        key: entry.id,
        label: entry.title,
        detail: `${format.date(entry.date)} · ${amount} · ${place}`,
        mark: CATEGORY_EMOJI[entry.category ?? "other"],
        run: () => {
          if (!isHere || !url) {
            return void go(groupUrl({ g: group.id, e: entry.id }));
          }
          const href = groupUrl({ ...withoutOverlay(url), e: entry.id });
          (url.e || url.new ? moveOverlay : openOverlay)(href);
        },
      };
    },
  );
}

const COMMANDS = [
  { command: "new", key: "new", icon: "plus", keys: "N" },
  { command: "settle", key: "settle", icon: "transfer", keys: "S" },
  { command: "search", key: "search", icon: "search", keys: "/" },
  { command: "invite", key: "invite", icon: "qr" },
  { command: "export", key: "export", icon: "download" },
  { command: "print", key: "print", icon: "note" },
  { command: "home", key: "home", icon: "groups", keys: "G H" },
  { command: "activity", key: "activity", icon: "activity", keys: "G A" },
  { command: "friends", key: "friendsPage", icon: "friends", keys: "G F" },
  { command: "sidebar", key: "sidebar", icon: "sidebar", keys: "B" },
  { command: "help", key: "help", icon: "note", keys: "?" },
] as const satisfies {
  command: Command;
  key: keyof typeof messages.en;
  icon: IconName;
  keys?: string;
}[];

/** Everything the palette offers for this text, best things first. */
export function useItems(text: string): {
  sections: Section[];
  completion?: string | undefined;
} {
  const t = useT(messages);
  const go = useGo();
  const language = useLanguage();
  const groups = useAppState((state) => state.groups);
  const hidden = useAppState((state) => state.profile?.hidden);
  const { sections: add, completion } = useAdd(text);
  const entries = useEntries(text);

  const { active, archived } = sortGroups(Object.values(groups));
  const places = best(text, [...active, ...archived], ({ name }) => name, MANY);
  const friends = text.trim()
    ? best(
        text,
        people(Object.values(groups), hidden ?? []),
        ({ name }) => name,
        MANY,
      )
    : [];
  const isDark = document.documentElement.dataset.theme === "dark";
  const actions: Item[] = [
    ...COMMANDS.filter(({ command }) => can(command)).map(
      ({ command, key, icon, ...other }) => ({
        key: command,
        label: t(key),
        mark: <Icon name={icon} />,
        ...other,
        run: () => void run(command),
      }),
    ),
    {
      key: "newGroup",
      label: t("newGroup"),
      mark: <Icon name="plus" />,
      run: () => void go(groupsUrl({ create: true })),
    },
    {
      key: "settings",
      label: t("settings"),
      mark: <Icon name="settings" />,
      run: () => void go(settingsUrl()),
    },
    {
      key: "theme",
      label: t(isDark ? "light" : "dark"),
      mark: <Icon name="eye" />,
      run: () => setPrefs({ theme: isDark ? "light" : "dark" }),
    },
    {
      key: "language",
      label: t("language"),
      mark: <Icon name="repeat" />,
      run: () => setPrefs({ lang: language === "de" ? "en" : "de" }),
    },
  ];

  const sections = [
    ...add,
    { title: t("entries"), items: entries },
    {
      title: t("groups"),
      items: places.map((group) => ({
        key: group.id,
        label: group.name,
        mark: <GroupMark group={group} size={28} />,
        run: () => void go(groupUrl({ g: group.id })),
      })),
    },
    {
      title: t("friends"),
      items: friends.map((person) => ({
        key: person.key,
        label: person.name,
        mark: (
          <Avatar
            name={person.name}
            emoji={person.emoji}
            color={person.color}
            imageId={person.imageId}
            size={28}
          />
        ),
        run: () => void go(friendUrl(person.key)),
      })),
    },
    { title: t("actions"), items: best(text, actions, ({ label }) => label) },
  ].filter(({ items }) => items.length > 0);
  return { sections, completion };
}
