"use client";

import { AppLink } from "../../components/AppLink";
import { CategoryIcon } from "../../components/CategoryIcon";
import { Icon } from "../../components/Icon";
import { Money } from "../../components/Money";
import { useEntryWords } from "../../features/entry/words/useEntryWords";
import { useFormat, useT } from "../../hooks/i18n";
import type { Entry, Group } from "../../lib/client";
import { common, kinds } from "../../lib/i18n/messages";
import { myEffect } from "../../lib/ledger";
import { messages } from "./messages";

/** The second line comes after the break, which is `before:order-1`. */
const WORDS = "order-2 mt-0.5 ml-auto text-meta";

/** What the entry did to my balance: words at the end of the second line, read first, and the amount above them. Whether that is still open, only the balance says. */
function Effect({ group, entry }: { group: Group; entry: Entry }) {
  "use memo";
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

export function EntryRow({
  group,
  entry,
  href,
  day,
  isNew,
  isWaiting,
}: {
  group: Group;
  entry: Entry;
  href: string;
  /** Stands in the margin of the first entry of its day. Null: not in order of time, so each row says its date. */
  day: { number: number; name: string; isFirst: boolean } | null;
  /** Just saved here, so it lights up once. */
  isNew: boolean;
  isWaiting: boolean;
}) {
  "use memo";
  const c = useT(common);
  const kind = useT(kinds);
  const format = useFormat();
  const words = useEntryWords(group);
  const isPayment = entry.kind === "payment";
  const isForeign = entry.currency !== group.currency;
  const pending = words.waiting(entry);

  return (
    <li
      className={`${isNew ? "row-new" : ""} ${!day || day.isFirst ? "border-t" : ""}`}
    >
      <AppLink
        href={href}
        overlay="push"
        data-entry={entry.id}
        className={`relative flex min-h-14 scroll-mb-22 gap-2.5 py-2 focus-visible:-outline-offset-3 active:bg-wash ${day ? "pl-11" : ""}`}
      >
        {day?.isFirst && (
          <span aria-hidden="true" className="absolute top-2 left-0">
            <span className="block text-go">{day.number}</span>
            <span className="mt-0.5 block text-meta text-muted">
              {day.name}
            </span>
          </span>
        )}
        {/* On a narrow phone it stands in the line of the title, so that the line below has room. */}
        <span className="mt-1.5 flex-none max-[24rem]:-mt-0.5 max-[24rem]:-mr-9.5">
          <CategoryIcon category={entry.category} kind={entry.kind} />
        </span>
        <span className="flex min-w-0 flex-1 flex-wrap gap-x-3 before:order-1 before:basis-full">
          <span className="min-w-0 flex-[1_1_7rem] font-medium wrap-anywhere hyphens-auto max-[24rem]:indent-8">
            {words.title(entry)}
          </span>
          <span className="order-2 mt-0.5 text-meta text-muted">
            <span className={day ? "sr-only" : ""}>
              {format.date(entry.date)}
              {" · "}
            </span>
            {isPayment ? kind("payment") : words.paid(entry)}
            {isForeign && ` (${format.money(entry.amount, entry.currency)})`}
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
      </AppLink>
    </li>
  );
}
