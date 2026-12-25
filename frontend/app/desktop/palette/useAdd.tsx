"use client";

import { type ReactNode, useEffect, useState } from "react";

import { Avatar } from "../../components/Avatar";
import { useActions, useAppState } from "../../hooks/data";
import { useFormat, useT } from "../../hooks/i18n";
import { useGo, useGroupUrl } from "../../hooks/screen";
import type { Category, Entry, Group, GroupId } from "../../lib/client";
import { todayLocal } from "../../lib/clock";
import { CATEGORIES } from "../../lib/domain/limits";
import { resultFor } from "../../lib/forms/draft";
import { handOver } from "../../lib/forms/handoff";
import { completions, parseQuickAdd } from "../../lib/forms/quickAdd";
import { markSaved } from "../../lib/forms/saved";
import { groupForNewEntry } from "../../lib/groupList";
import { haptic } from "../../lib/haptics";
import { categories, CATEGORY_EMOJI, common } from "../../lib/i18n/messages";
import { moveOverlay, openOverlay } from "../../lib/navigate";
import { showToast } from "../../lib/toast";
import { groupUrl, withoutOverlay } from "../../lib/urls";
import { messages } from "./messages";
import { entryOf, presetOf } from "./quick";

export interface Item {
  key: string;
  /** What it does, in one sentence. */
  label: string;
  /** Shown instead, with the amount at the end of the row. */
  title?: string;
  amount?: string;
  detail?: string | undefined;
  mark: ReactNode;
  /** The shortcut that does the same. */
  keys?: string | undefined;
  /** Without `line` and `run` it only says something. */
  line?: string;
  run?: () => void;
  /** With Shift. An expense without this opens in the editor in any case. */
  edit?: () => void;
}
export interface Section {
  title: string;
  items: Item[];
}

const SELF = ["me", "you", "ich", "du", "mir"];
const NO_ENTRIES: Record<string, Entry> = {};

const categoryNames = Object.fromEntries(
  CATEGORIES.map((id) => [id, [categories.en[id], categories.de[id], id]]),
) as Record<Category, string[]>;

/** The open group, else the one used last. */
function useTarget(): { group: Group | null; isOpen: boolean } {
  const url = useGroupUrl();
  const groups = useAppState((state) => state.groups);
  const { readLast } = useActions();
  const [last, setLast] = useState<GroupId | null>(null);
  useEffect(() => {
    void readLast<GroupId>("group").then(setLast);
  }, [readLast]);
  const open = url && groups[url.g];
  return {
    group: open || groupForNewEntry(Object.values(groups), last),
    isOpen: Boolean(open),
  };
}

/**
 * The expense a line stands for, or what its last word can become. `completion`: the line with that word finished,
 * also when it is understood already.
 */
export function useAdd(text: string): {
  sections: Section[];
  completion?: string | undefined;
} {
  const t = useT(messages);
  const c = useT(common);
  const category = useT(categories);
  const format = useFormat();
  const go = useGo();
  const actions = useActions();
  const url = useGroupUrl();
  const { group, isOpen } = useTarget();
  const byId = useAppState(
    (state) => state.entries[group?.id ?? ""] ?? NO_ENTRIES,
  );
  if (!group || !text) return { sections: [] };
  const entries = Object.values(byId);
  const active = group.members.filter(({ archived }) => !archived);
  const nameOf = (id: string) =>
    id === group.me
      ? c("you")
      : (active.find((member) => member.id === id)?.name ?? "");

  const asItems = <K extends string>(
    found: { key: K; label: string; line: string }[],
    markOf: (key: K) => ReactNode,
  ): Item[] =>
    found.map(({ key, label, line }) => ({
      key,
      label,
      line,
      mark: markOf(key),
    }));
  const payers = asItems(
    completions(
      text,
      "@",
      active.map(({ id, name }) => ({
        key: id,
        label: name,
        names: id === group.me ? SELF : [],
      })),
    ),
    (id) => {
      const { name, emoji, color } = active.find((one) => one.id === id)!;
      return <Avatar name={name} emoji={emoji} color={color} size={28} />;
    },
  );
  const today = todayLocal();
  const quick = parseQuickAdd(text, {
    group,
    today,
    self: SELF,
    categoryNames,
  });
  /** A finished line with only one meaning can be saved as it is. */
  const isOpenWord = (options: Item[]) =>
    options.length > 1 || (options.length === 1 && !quick?.clear);
  const tags = asItems(
    completions(
      text,
      "#",
      CATEGORIES.map((id) => ({
        key: id,
        label: category(id),
        names: categoryNames[id],
      })),
    ),
    (id) => CATEGORY_EMOJI[id],
  );
  const line = [...payers, ...tags][0]?.line;
  const isFinished = line?.trim().toLowerCase() === text.toLowerCase();
  const completion = isFinished ? undefined : line;
  if (isOpenWord(payers))
    return { sections: [{ title: t("payer"), items: payers }], completion };
  if (isOpenWord(tags))
    return { sections: [{ title: t("category"), items: tags }], completion };

  if (!quick) return { sections: [], completion };
  const { separator } = format;
  const made = entryOf(quick, group, entries, { today, separator });
  const preset = presetOf(quick, entries);

  const edit = () => {
    handOver(group.id, preset);
    const href = groupUrl({
      ...(isOpen && url ? withoutOverlay(url) : {}),
      g: group.id,
      new: true,
    });
    if (!isOpen || !url) return void go(href);
    (url.e || url.new ? moveOverlay : openOverlay)(href);
  };
  const save = () => {
    if (!made) return edit();
    const { undo } = actions.createEntry(group.id, {
      ...made.input,
      id: made.id,
    });
    const { effect, share } = resultFor(group.me, made.id, made.input);
    const money = (amount: number) => format.money(amount, group.currency);
    haptic("saved");
    markSaved(made.id);
    showToast({
      text:
        effect > 0
          ? t("added", { amount: money(effect) })
          : share > 0
            ? t("addedOwe", { amount: money(share) })
            : t("addedNone"),
      undo: undo ?? undefined,
    });
  };

  const name = quick.title || t("untitled");
  const payer = quick.payer ?? group.me;
  const parts = [
    payer === group.me ? t("paidByMe") : t("paidBy", { name: nameOf(payer) }),
    group.defaultSplit.mode === "equal"
      ? t("equally", { count: active.length })
      : t("usual"),
    !isOpen && t("inGroup", { group: group.name }),
  ].filter(Boolean);
  const day = quick.date && quick.date !== today && format.date(quick.date);
  const { minor, currency } = quick;
  const amount = minor === null ? "" : format.money(minor, currency);
  const item: Item = {
    key: "add",
    label: made
      ? t("addThis", { title: name, amount })
      : t("check", { title: name }),
    ...(made && { title: name }),
    amount,
    detail: [
      day,
      preset.category && category(preset.category),
      made ? `${parts.join(", ")}.` : t("inEditor"),
    ]
      .filter(Boolean)
      .join(" · "),
    mark: CATEGORY_EMOJI[preset.category ?? "other"],
    run: save,
    ...(made && { edit }),
  };
  return { sections: [{ title: t("add"), items: [item] }], completion };
}
