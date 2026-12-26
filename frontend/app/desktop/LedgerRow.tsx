"use client";

import { AppLink } from "../components/AppLink";
import { Avatar, FaceRow } from "../components/Avatar";
import { CategoryIcon } from "../components/CategoryIcon";
import { Icon, type IconName } from "../components/Icon";
import { Menu } from "../components/Menu";
import { Money } from "../components/Money";
import { useFormat, useT } from "../hooks/i18n";
import type { Entry, EntryId, Group } from "../lib/client";
import { common } from "../lib/i18n/messages";
import { myEffect } from "../lib/ledger";
import { moveOverlay, openOverlay } from "../lib/navigate";
import { focusHeading } from "./focus";
import { EFFECT, PAYER, QUIET, SMALL_ICON, SPLIT } from "./looks";
import { messages } from "./messages";
import { whoPaid } from "../features/entry/words/people";
import { useEntryWords } from "../features/entry/words/useEntryWords";

export interface RowActions {
  onPick: (id: EntryId, range: boolean) => void;
  onDelete: (entry: Entry) => void;
  /** Editing needs a connection; then the link says so and stays here. */
  onBlocked?: (() => void) | undefined;
}

function Effect({
  entry,
  group,
  waiting,
}: {
  entry: Entry;
  group: Group;
  /** Who has to say that a payment has arrived. */
  waiting: string | null;
}) {
  "use memo";
  const t = useT(messages);
  const c = useT(common);
  const format = useFormat();
  if (entry.kind === "payment") {
    const done = entry.payers[group.me]
      ? "sent"
      : entry.shares[group.me]
        ? "received"
        : null;
    const text = waiting ?? (done && t(done));
    return (
      <span
        title={text ?? undefined}
        className="block truncate text-meta text-muted"
      >
        {text}
      </span>
    );
  }
  const effect = myEffect(entry, group.me);
  if (effect === null) {
    return (
      <span className="text-meta text-muted">
        <span aria-hidden="true">–</span>
        <span className="sr-only">{c("notInvolved")}</span>
      </span>
    );
  }
  const amount = format.money(Math.abs(effect), group.currency);
  const isRefund = entry.kind === "refund";
  return (
    <span
      className={`font-bold whitespace-nowrap figures ${effect > 0 ? "text-plus" : effect === 0 ? "text-muted" : ""}`}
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
    <span className="flex-none text-muted" title={label}>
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
      tabIndex={-1}
      title={label}
      aria-disabled={onBlocked ? true : undefined}
      onClick={(event) => {
        if (!onBlocked) return;
        event.preventDefault();
        onBlocked();
      }}
      className={`icon-button ${SMALL_ICON} hover:bg-line`}
    >
      <Icon name={icon} size={16} />
    </AppLink>
  );
}

/** What the line above a row sets off: nothing, the entry before, or the day before. */
export type Edge = "none" | "entry" | "day";

export function LedgerRow({
  group,
  entry,
  isDated,
  edge,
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
  /** In order of time: the day stands once, beside its first entry. */
  isDated: boolean;
  edge: Edge;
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
  const people = group.members.filter(({ id }) => entry.shares[id]);
  const { first } = whoPaid(entry, group.me);
  const payer = group.members.find(({ id }) => id === first);
  const show = overlay === "push" ? openOverlay : moveOverlay;
  const isForeign = entry.currency !== group.currency;
  const date = format.date(entry.date);
  const cell = edge === "none" ? "" : "border-t";

  // Without `align-middle` the cells inherit it, and every new colour of a row would mean new styles for all of them.
  return (
    <tr
      data-entry={entry.id}
      data-kind={entry.kind}
      className={`group/row data-over:*:[box-shadow:inset_0_3px_var(--ink),inset_0_-3px_var(--ink)] scroll-my-28 cursor-pointer hover:bg-wash focus-within:bg-wash [&>*]:h-10 [&>*]:py-0 [&>*]:align-middle pointer-coarse:[&>*]:h-12 compact:pointer-fine:[&>*]:h-8 ${
        isOpen || isPicked ? "bg-wash" : ""
      } ${isFresh ? "row-new" : ""}`}
    >
      <td className={`select-none ${isOpen ? "mark-left" : ""}`}>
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
          className={`check mx-auto size-5 ${QUIET} group-focus-within/row:opacity-100 group-hover/row:opacity-100`}
        />
      </td>
      <td
        className={`text-meta whitespace-nowrap text-muted ${isDated && edge === "entry" ? "" : cell}`}
      >
        <span className={isDated ? "sr-only" : ""}>{date}</span>
        {isDated && edge !== "entry" && (
          <span aria-hidden="true" className="figures">
            <span className="mr-1.5 inline-block min-w-5 text-go text-ink">
              {Number(entry.date.slice(8))}
            </span>
            {format.date(entry.date, "weekday")}
          </span>
        )}
      </td>
      <th
        scope="row"
        abbr={title}
        className={`${cell} relative pr-3 text-left font-normal`}
      >
        <span className="flex items-center gap-2.5">
          <span className="compact:pointer-fine:hidden">
            <CategoryIcon category={entry.category} kind={entry.kind} />
          </span>
          <span className="flex min-w-0 flex-1 items-center gap-1.5">
            <AppLink
              data-row
              href={href}
              overlay={overlay}
              aria-current={isOpen ? "true" : undefined}
              onClick={isOpen ? focusHeading : undefined}
              title={title}
              className="min-w-0 truncate font-medium"
            >
              {title}
            </AppLink>
            {entry.imageId && <Sign icon="camera" label={t("hasPhoto")} />}
            {entry.note && <Sign icon="note" label={t("hasNote")} />}
            {entry.ruleId && <Sign icon="repeat" label={t("repeats")} />}
            {isWaiting && <Sign icon="clock" label={c("waiting")} />}
          </span>
        </span>
        {!isPayment && (
          // For the mouse only: the menu of the row holds both, and so do the keys.
          <span
            aria-hidden="true"
            className="absolute inset-y-px right-2 flex items-center [background:linear-gradient(90deg,transparent,var(--wash)_25%)] pl-6 opacity-0 group-hover/row:opacity-100 pointer-events-none group-hover/row:pointer-events-auto [@media(hover:none)]:hidden"
          >
            <RowLink
              href={editHref}
              overlay={overlay}
              icon="edit"
              label={c("edit")}
              onBlocked={onBlocked}
            />
            <RowLink
              href={copyHref}
              overlay={overlay}
              icon="duplicate"
              label={t("duplicate")}
            />
          </span>
        )}
      </th>
      <td className={cell} title={isPayment ? undefined : words.paidBy(entry)}>
        <span className="flex items-center gap-2">
          {payer && <Avatar {...payer} size={18} />}
          <span className={`min-w-0 truncate ${PAYER}`}>
            {words.payer(entry).name}
          </span>
        </span>
      </td>
      <td className={`${cell} ${SPLIT}`}>
        {!isPayment && <FaceRow members={people} max={3} size={18} />}
      </td>
      <td className={`${cell} pl-2 text-right`}>
        <span className="flex flex-col-reverse items-end leading-4.5 @min-[48rem]/ledger:flex-row @min-[48rem]/ledger:items-baseline @min-[48rem]/ledger:justify-end @min-[48rem]/ledger:gap-2">
          {isForeign && (
            <Money
              amount={entry.amount}
              currency={entry.currency}
              className="text-meta leading-4 text-muted @max-[30rem]/ledger:hidden"
            />
          )}
          <Money
            amount={
              entry.kind === "refund" ? -entry.baseAmount : entry.baseAmount
            }
            currency={group.currency}
            className={isPayment ? "text-muted" : ""}
          />
        </span>
        <span className="block leading-4.5 @min-[30rem]/ledger:hidden">
          <Effect entry={entry} group={group} waiting={waiting} />
        </span>
      </td>
      <td className={`${cell} ${EFFECT} pl-2 text-right`}>
        <Effect entry={entry} group={group} waiting={waiting} />
      </td>
      <td>
        <span
          className={`grid place-items-center ${QUIET} group-focus-within/row:opacity-100 group-hover/row:opacity-100 has-aria-expanded:opacity-100 [&>.icon-button]:-outline-offset-3 pointer-fine:[&>.icon-button]:size-8`}
        >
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
        </span>
      </td>
    </tr>
  );
}
