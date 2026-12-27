"use client";

import { memo } from "react";

import { CategoryIcon } from "../../components/CategoryIcon";
import { Icon } from "../../components/Icon";
import { Money } from "../../components/Money";
import { useEntryWords } from "../../features/entry/words/useEntryWords";
import { useFormat, useT } from "../../hooks/i18n";
import type { Entry, EntryId, Group } from "../../lib/client";
import { common, kinds } from "../../lib/i18n/messages";
import { myEffect } from "../../lib/ledger";
import { SwipeRow } from "../swipe/SwipeRow";
import { messages } from "./messages";

/** The second line comes after the break, which is `before:order-1`. */
const WORDS = "order-2 mt-0.5 ml-auto text-meta";

/** What the entry did to my balance: words at the end of the second line, read first, and the amount above them. Whether that is still open, only the balance says. */
function Effect({ group, entry }: { group: Group; entry: Entry }) {
  const t = useT(messages);
  const c = useT(common);
  const effect = myEffect(entry, group.me);
  if (!effect)
    return (
      <span className={`${WORDS} text-muted`}>
        {effect === null ? c("notInvolved") : t("even")}
      </span>
    );
  const isRefund = entry.kind === "refund";
  const isBack = effect > 0;
  return (
    <>
      <span className={`${WORDS} ${isBack ? "text-plus" : "text-muted"}`}>
        {isBack
          ? c(isRefund ? "backToMe" : "lentByMe")
          : c(isRefund ? "backToOthers" : "lentToMe")}
      </span>{" "}
      <Money
        amount={Math.abs(effect)}
        currency={group.currency}
        className={`ml-auto font-bold ${isBack ? "text-plus" : ""}`}
      />
    </>
  );
}

/** In one line, in which only the end of the name gives way. Large text on a phone needs all lines it can get. */
function Paid({ text, name }: { text: string; name: string }) {
  const start = [...name].slice(0, 3).join("");
  return (
    <>
      <span className="sr-only max-[16rem]:not-sr-only">{text}</span>
      <span
        aria-hidden="true"
        className="grid grid-cols-[auto_minmax(1em,max-content)_auto] whitespace-pre max-[16rem]:hidden"
      >
        <span>{start}</span>
        <span className="truncate">{name.slice(start.length)}</span>
        <span>{text.slice(name.length)}</span>
      </span>
    </>
  );
}

/** Hundreds of them, so each renders only when it changes itself: `group` comes from `useShown`. */
export const EntryRow = memo(function EntryRow({
  group,
  entry,
  href,
  day,
  isFirst,
  isNew,
  isWaiting,
  onEdit,
  onDelete,
}: {
  group: Group;
  entry: Entry;
  href: string;
  /** The day of the week. Without one the list is not in order of time, so each row says its date. */
  day: string | null;
  /** Of its day, which then stands in the margin. */
  isFirst: boolean;
  /** Just saved here, so it lights up once. */
  isNew: boolean;
  isWaiting: boolean;
  onEdit: (id: EntryId) => void;
  /** Asks first if the entry repeats. With what to say about it. */
  onDelete: (entry: Entry, text: string) => void;
}) {
  const c = useT(common);
  const kind = useT(kinds);
  const format = useFormat();
  const words = useEntryWords(group);
  const isPayment = entry.kind === "payment";
  const pending = words.waiting(entry);
  const paid = words.paid(entry);
  const { name } = words.payer(entry);
  const isLong = !isPayment && name.length > 5 && paid.startsWith(name);

  return (
    <SwipeRow
      href={href}
      overlay="push"
      data-entry={entry.id}
      className={`${isNew ? "row-new" : ""} ${isFirst ? "border-t" : ""}`}
      // The browser skips what is not on the screen: with 1,000 rows every way back took a second. Two lines without the padding are 2.57rem high; any other guess makes the page jump.
      linkClass={`min-h-14 [content-visibility:auto] [contain-intrinsic-size:auto_2.57rem] scroll-mb-24 gap-2.5 py-2 ${day ? "pl-[calc(var(--m)+2.75rem)]" : ""}`}
      right={
        isPayment
          ? undefined
          : { icon: "edit", colour: "bg-ink", act: () => onEdit(entry.id) }
      }
      left={{
        icon: "trash",
        colour: "bg-error",
        act: () => onDelete(entry, words.deleted(entry)),
        leaves: !entry.ruleId,
      }}
    >
      {day && isFirst && (
        <span aria-hidden="true" className="absolute top-2 left-(--m)">
          <span className="block text-go">{Number(entry.date.slice(8))}</span>
          <span className="mt-0.5 block text-meta text-muted">{day}</span>
        </span>
      )}
      {/* On a narrow phone it stands in the line of the title, so that the line below has room. */}
      <span className="mt-1.5 flex-none max-[24rem]:-mt-0.5 max-[24rem]:-mr-9.5">
        <CategoryIcon category={entry.category} kind={entry.kind} />
      </span>
      <span className="flex min-w-0 flex-1 flex-wrap gap-x-3 before:order-1 before:basis-full">
        <span className="min-w-0 flex-[1_1_7rem] font-medium wrap-anywhere hyphens-auto max-[24rem]:pl-8">
          {words.title(entry)}
        </span>
        <span
          className={`order-2 mt-0.5 text-meta text-muted ${isLong ? "flex flex-[1_1_0] max-[16rem]:basis-full" : ""}`}
        >
          <span className={day ? "sr-only" : "whitespace-pre"}>
            {format.date(entry.date)}
            {" · "}
          </span>
          {isPayment ? (
            kind("payment")
          ) : isLong ? (
            <Paid text={paid} name={name} />
          ) : (
            paid
          )}
          {pending && ` · ${pending}`}
        </span>
        {isPayment ? (
          <Money
            amount={entry.baseAmount}
            currency={group.currency}
            className="ml-auto font-medium"
          />
        ) : (
          <Effect group={group} entry={entry} />
        )}
        {isWaiting && (
          <span className="order-3 mt-0.5 flex basis-full items-center gap-1 text-meta">
            <Icon name="clock" size={16} />
            {c("waiting")}
          </span>
        )}
      </span>
    </SwipeRow>
  );
});
