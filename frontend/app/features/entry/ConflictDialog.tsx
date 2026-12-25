"use client";

import { useEffect, useState } from "react";

import { Foot } from "../../components/Foot";
import { Button } from "../../components/Button";
import { Dialog } from "../../components/Dialog";
import { Slab } from "../../components/Slab";
import { useActions, useAppState, useSync } from "../../hooks/data";
import { useFormat, useT } from "../../hooks/i18n";
import type { QueueItem } from "../../hooks/data";
import type { EntryInput, Group, Ulid } from "../../lib/client";
import { percentText } from "../../lib/forms/draft";
import { categories, common, kinds } from "../../lib/i18n/messages";
import { closeToast, getToast } from "../../lib/toast";
import { type DifferentField, differences, partsOf } from "./entry";
import { messages } from "./conflict/messages";
import { useEntryWords } from "./words/useEntryWords";

const SPLITS = {
  equal: "equal",
  shares: "shares",
  percent: "percent",
  exact: "exact",
  items: "itemised",
} as const;

/** One field of an entry as text. */
function useWriter(group: Group) {
  const t = useT(messages);
  const category = useT(categories);
  const kind = useT(kinds);
  const format = useFormat();
  const { nameOf } = useEntryWords(group);

  const people = (parts: Record<string, number>, amounts: boolean) =>
    partsOf(parts, group)
      .map(({ id, amount }) =>
        amounts ? `${nameOf(id)} ${amount}` : nameOf(id),
      )
      .join(", ");
  const split = ({ split, currency }: EntryInput) => {
    const { mode } = split;
    if (mode === "equal")
      return `${t("equal")}: ${split.members.map(nameOf).join(", ")}`;
    if (mode === "items")
      return `${t("itemised")}: ${split.items.map(({ name, price }) => `${name} ${format.money(price, currency)}`).join(", ")}`;
    if (mode === "exact")
      return `${t("exact")}: ${partsOf(split.values, group)
        .map(
          ({ id, amount }) => `${nameOf(id)} ${format.money(amount, currency)}`,
        )
        .join(", ")}`;
    const values =
      mode === "percent"
        ? partsOf(split.values, group)
            .map(
              ({ id, amount }) =>
                `${nameOf(id)} ${percentText(amount, format.separator)} %`,
            )
            .join(", ")
        : people(split.values, true);
    return `${t(SPLITS[mode])}: ${values}`;
  };
  return (field: DifferentField, version: EntryInput): string => {
    switch (field) {
      case "amount":
        return format.money(version.amount, version.currency);
      case "baseAmount":
        return format.money(version.baseAmount, group.currency);
      case "date":
        return format.date(version.date);
      case "category":
        return version.category ? category(version.category) : "";
      case "kind":
        return kind(version.kind);
      case "payers":
        return partsOf(version.payers, group)
          .map(
            ({ id, amount }, _index, { length }) =>
              nameOf(id) +
              (length > 1 ? ` ${format.money(amount, version.currency)}` : ""),
          )
          .join(", ");
      case "split":
        return split(version);
      default:
        return version[field];
    }
  };
}

function Conflict({
  group,
  item,
  onClose,
}: {
  group: Group;
  item: QueueItem;
  onClose: () => void;
}) {
  const t = useT(messages);
  const c = useT(common);
  const words = useEntryWords(group);
  const write = useWriter(group);
  const { discard, keepMine } = useActions();
  const { current, mutation } = item;
  const mine = mutation.kind === "entry.update" ? mutation.update : null;
  const isGone = item.error === "entry_deleted";
  const author = current?.updatedBy;
  // A rule has no name, and my other device is not somebody else.
  const name = author?.id === group.me ? undefined : author?.name;
  const rows =
    current && mine && !isGone ? differences(current, mine, write) : [];

  const isDeletion = mutation.kind === "entry.delete";
  const text = () => {
    if (isGone)
      return name ? t("deletedMeanwhile", { name }) : t("deletedPlain");
    if (isDeletion)
      return name
        ? t("changedBeforeDelete", { name })
        : t("changedBeforeDeletePlain");
    return name ? t("changedMeanwhile", { name }) : t("changedPlain");
  };
  useEffect(() => {
    // It said "Saved" a moment ago, which was not to be.
    if (getToast()?.tone === "info") closeToast();
  }, []);
  const drop = {
    onClick: () => discard(item.id),
    label: isGone ? c("close") : t(isDeletion ? "keepIt" : "useTheirs"),
  };
  const keep = {
    onClick: () => keepMine(item.id),
    label: t(isGone ? "restoreMine" : isDeletion ? "deleteAnyway" : "keepMine"),
  };
  return (
    <Dialog
      title={current ? words.title(current) : t("conflictTitle")}
      onClose={onClose}
      footer={
        <Foot
          words={
            <>
              <Button onClick={drop.onClick}>{drop.label}</Button>
              {isDeletion && (
                <Button variant="danger" onClick={keep.onClick}>
                  {keep.label}
                </Button>
              )}
            </>
          }
        >
          {!isDeletion && (
            <Slab icon="check" onClick={keep.onClick}>
              {keep.label}
            </Slab>
          )}
        </Foot>
      }
    >
      <p>{text()}</p>
      {rows.length > 0 && (
        <table className="mt-4 w-full table-fixed text-left">
          <thead className="text-meta text-muted">
            <tr>
              <td className="w-[28%]" />
              <th scope="col" className="py-2 pr-3 font-medium">
                {name ?? t("theirs")}
              </th>
              <th scope="col" className="py-2 font-medium">
                {t("mine")}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ field, theirs, mine: own }) => (
              <tr key={field} className="border-t align-baseline">
                <th
                  scope="row"
                  className="py-2.5 pr-3 text-meta font-normal text-muted"
                >
                  {t(field, { currency: group.currency })}
                </th>
                <td className="py-2.5 pr-3 wrap-anywhere">
                  {theirs || t("empty")}
                </td>
                <td className="py-2.5 font-medium wrap-anywhere">
                  {own || t("empty")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Dialog>
  );
}

/** Somebody else was faster. Closing decides nothing: the change stays listed in the group. */
export function ConflictDialog({
  queueItem,
  onClose,
}: {
  queueItem: Ulid;
  onClose?: () => void;
}) {
  const { queue } = useSync();
  const [isClosed, setIsClosed] = useState(false);
  const item = queue.find(({ id }) => id === queueItem);
  const group = useAppState((state) => state.groups[item?.groupId ?? ""]);
  if (!item || !group || isClosed) return null;
  return (
    <Conflict
      group={group}
      item={item}
      onClose={onClose ?? (() => setIsClosed(true))}
    />
  );
}
