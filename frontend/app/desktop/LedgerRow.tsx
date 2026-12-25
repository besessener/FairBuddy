"use client";

import { AppLink } from "../components/AppLink";
import { AvatarStack } from "../components/AvatarStack";
import { CategoryIcon } from "../components/CategoryIcon";
import { Icon, type IconName } from "../components/Icon";
import { Menu } from "../components/Menu";
import { Money } from "../components/Money";
import { useFormat, useT } from "../hooks/i18n";
import type { Entry, EntryId, Group } from "../lib/client";
import { todayLocal } from "../lib/clock";
import { common } from "../lib/i18n/messages";
import { myEffect } from "../lib/ledger";
import { moveOverlay, openOverlay } from "../lib/navigate";
import { focusHeading } from "./focus";
import { EFFECT, PAYER, SPLIT } from "./looks";
import { SMALL_ICON } from "./looks";
import { messages } from "./messages";
import { useEntryWords } from "../features/entry/words/useEntryWords";

export interface RowActions {
  onPick: (id: EntryId, range: boolean) => void;
  onDelete: (entry: Entry) => void;
  /** Editing needs a connection; then the link says so and stays here. */
  onBlocked?: (() => void) | undefined;
}

function Effect({ entry, group }: { entry: Entry; group: Group }) {
  "use memo";
  const c = useT(common);
  const format = useFormat();
  if (entry.kind === "payment") return null;
  const effect = myEffect(entry, group.me);
  if (effect === null) {
    return (
      <span className="text-small text-muted-foreground">
        <span aria-hidden="true">–</span>
        <span className="sr-only">{c("notInvolved")}</span>
      </span>
    );
  }
  const amount = format.money(Math.abs(effect), group.currency);
  const isRefund = entry.kind === "refund";
  return (
    <span
      className={`text-small whitespace-nowrap tabular-nums ${effect > 0 ? "text-positive" : effect === 0 ? "text-muted-foreground" : ""}`}
    >
      <span aria-hidden="true">
        {format.money(effect, group.currency, true)}
      </span>
      <span className="sr-only">
        {effect === 0
          ? c("settled")
          : `${
              effect > 0
                ? c(isRefund ? "backToMe" : "lentByMe")
                : c(isRefund ? "backToOthers" : "lentToMe")
            } ${amount}`}
      </span>
    </span>
  );
}

function Sign({ icon, label }: { icon: IconName; label: string }) {
  return (
    <span className="flex-none text-muted-foreground" title={label}>
      <Icon name={icon} size={16} />
      <span className="sr-only">{label}</span>
    </span>
  );
}

function RowLink({
  href,
  overlay,
  icon,
  label,
  onBlocked,
}: {
  href: string;
  overlay: "push" | "replace";
  icon: IconName;
  label: string;
  onBlocked?: (() => void) | undefined;
}) {
  "use memo";
  return (
    <AppLink
      href={href}
      overlay={overlay}
      aria-label={label}
      title={label}
      aria-disabled={onBlocked ? true : undefined}
      onClick={(event) => {
        if (!onBlocked) return;
        event.preventDefault();
        onBlocked();
      }}
      className={`icon-button ${SMALL_ICON} hover:bg-border`}
    >
      <Icon name={icon} size={16} />
    </AppLink>
  );
}

const CELL =
  "border-t px-2 py-1 group-first/body:border-t-0 compact:pointer-fine:py-0";

export function LedgerRow({
  group,
  entry,
  inMonth,
  isOpen,
  isFresh,
  isPicked,
  isWaiting,
  href,
  editHref,
  copyHref,
  overlay,
  onPick,
  onDelete,
  onBlocked,
}: {
  group: Group;
  entry: Entry;
  /** The heading above says which month and year. */
  inMonth: boolean;
  isOpen: boolean;
  isFresh: boolean;
  isPicked: boolean;
  isWaiting: boolean;
  href: string;
  editHref: string;
  copyHref: string;
  overlay: "push" | "replace";
} & RowActions) {
  "use memo";
  const t = useT(messages);
  const c = useT(common);
  const format = useFormat();
  const words = useEntryWords(group);
  const title = words.title(entry);
  const isPayment = entry.kind === "payment";
  const waiting = words.waiting(entry);
  const thisYear = entry.date.slice(0, 4) === todayLocal().slice(0, 4);
  const date = format.date(entry.date, inMonth && !thisYear ? "day" : "short");
  const people = group.members.filter(({ id }) => entry.shares[id]);
  const under = [isPayment ? null : words.paidBy(entry), waiting].filter(
    Boolean,
  );
  const show = overlay === "push" ? openOverlay : moveOverlay;
  const isForeign = entry.currency !== group.currency;

  return (
    <tr
      data-entry={entry.id}
      data-kind={entry.kind}
      className={`group/row data-over:*:shadow-[inset_0_3px_0_var(--foreground),inset_0_-3px_0_var(--foreground)] scroll-my-28 cursor-pointer hover:bg-muted focus-within:bg-muted [&>td]:h-13 compact:pointer-fine:[&>td]:h-9 compact:pointer-fine:[&_.icon-button]:size-8 ${
        isOpen ? "bg-muted" : isPicked ? "bg-accent-soft" : ""
      } ${isFresh ? "row-new" : ""}`}
    >
      <td
        className={`${CELL} select-none ${isOpen ? "shadow-[inset_3px_0_0_var(--foreground)]" : ""}`}
      >
        <input
          type="checkbox"
          checked={isPicked}
          aria-label={t("selectRow", {
            title,
            date: format.date(entry.date, "long"),
          })}
          onChange={(event) =>
            onPick(entry.id, (event.nativeEvent as MouseEvent).shiftKey)
          }
          className="check mx-auto block size-5"
        />
      </td>
      <td
        className={`${CELL} text-small whitespace-nowrap text-muted-foreground`}
      >
        {date}
      </td>
      <th
        scope="row"
        abbr={title}
        className={`${CELL} relative text-left font-normal`}
      >
        <span className="flex items-center gap-3">
          <span className="compact:pointer-fine:hidden">
            <CategoryIcon
              category={entry.category}
              kind={entry.kind}
              size={28}
            />
          </span>
          <span className="min-w-0 flex-1 compact:pointer-fine:flex compact:pointer-fine:items-baseline compact:pointer-fine:gap-2">
            <span className="flex min-w-0 items-center gap-1.5">
              <AppLink
                data-row
                href={href}
                overlay={overlay}
                aria-current={isOpen ? "true" : undefined}
                onClick={isOpen ? focusHeading : undefined}
                title={title}
                className={`min-w-0 truncate rounded-tag text-[0.9375rem] leading-5 ${isPayment ? "" : "font-semibold"}`}
              >
                {title}
              </AppLink>
              {entry.imageId && <Sign icon="camera" label={t("hasPhoto")} />}
              {entry.note && <Sign icon="note" label={t("hasNote")} />}
              {entry.ruleId && <Sign icon="repeat" label={t("repeats")} />}
              {isWaiting && <Sign icon="clock" label={c("waiting")} />}
            </span>
            {under.length > 0 && (
              <span
                className={`block min-w-0 truncate text-small leading-4.5 text-muted-foreground ${waiting ? "" : "@min-[52rem]/ledger:hidden"}`}
              >
                {under.join(" · ")}
              </span>
            )}
          </span>
        </span>
        {!isPayment && (
          <span className="absolute inset-y-px right-0 flex items-center bg-linear-to-r from-transparent to-25% pl-6 opacity-0 group-focus-within/row:opacity-100 group-hover/row:opacity-100 pointer-events-none group-focus-within/row:pointer-events-auto group-hover/row:pointer-events-auto to-muted [@media(hover:none)]:hidden">
            <RowLink
              href={editHref}
              overlay={overlay}
              icon="edit"
              label={t("editNamed", { title })}
              onBlocked={onBlocked}
            />
            <RowLink
              href={copyHref}
              overlay={overlay}
              icon="duplicate"
              label={t("duplicateNamed", { title })}
            />
          </span>
        )}
      </th>
      <td className={`${CELL} ${PAYER} truncate text-small`}>
        {isPayment ? "" : words.payer(entry).name}
      </td>
      <td className={`${CELL} ${SPLIT}`}>
        {!isPayment && <AvatarStack members={people} max={3} />}
      </td>
      <td className={`${CELL} text-right`}>
        <Money
          amount={
            entry.kind === "refund" ? -entry.baseAmount : entry.baseAmount
          }
          currency={group.currency}
          className={`text-[0.9375rem] leading-5 ${isPayment ? "text-muted-foreground" : "font-semibold"}`}
        />
        {isForeign && (
          <span className="hidden text-[0.8125rem] leading-4 text-muted-foreground @min-[40rem]/ledger:block compact:pointer-fine:hidden">
            <Money amount={entry.amount} currency={entry.currency} />
          </span>
        )}
        <span className="block leading-4.5 @min-[40rem]/ledger:hidden">
          <Effect entry={entry} group={group} />
        </span>
      </td>
      <td className={`${CELL} ${EFFECT} text-right`}>
        <Effect entry={entry} group={group} />
      </td>
      <td className={`${CELL} px-0`}>
        <Menu
          label={t("moreFor", { title })}
          items={[
            {
              label: t("open"),
              icon: "forward",
              onSelect: () => show(href),
            },
            ...(isPayment
              ? []
              : [
                  {
                    label: c("edit"),
                    icon: "edit" as const,
                    onSelect: onBlocked ?? (() => show(editHref)),
                  },
                  {
                    label: t("duplicate"),
                    icon: "duplicate" as const,
                    onSelect: () => show(copyHref),
                  },
                ]),
            {
              label: c("delete"),
              icon: "trash",
              danger: true,
              onSelect: () => onDelete(entry),
            },
          ]}
        />
      </td>
    </tr>
  );
}
