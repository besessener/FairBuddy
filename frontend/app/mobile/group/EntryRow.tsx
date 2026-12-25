"use client";

import { AppLink } from "../../components/AppLink";
import { CategoryIcon } from "../../components/CategoryIcon";
import { Icon } from "../../components/Icon";
import { Money } from "../../components/Money";
import { useEntryWords } from "../../features/entry/words/useEntryWords";
import { useFormat, useT } from "../../hooks/i18n";
import type { Entry, Group } from "../../lib/client";
import { common } from "../../lib/i18n/messages";
import { myEffect } from "../../lib/ledger";
import { messages } from "./messages";

/** What the entry did to my balance: the amount over its words, which are read first. Whether that is still open, only the balance says. */
function Effect({ group, entry }: { group: Group; entry: Entry }) {
  "use memo";
  const t = useT(messages);
  const c = useT(common);
  const effect = myEffect(entry, group.me);
  if (!effect)
    return (
      <span className="ml-auto text-meta text-muted">
        {effect === null ? c("notInvolved") : t("even")}
      </span>
    );
  const isRefund = entry.kind === "refund";
  const words =
    effect > 0
      ? c(isRefund ? "backToMe" : "lentByMe")
      : c(isRefund ? "backToOthers" : "lentToMe");
  return (
    <span
      className={`ml-auto flex flex-col-reverse items-end ${effect > 0 ? "text-plus" : ""}`}
    >
      <span className={`text-meta ${effect > 0 ? "" : "text-muted"}`}>
        {words}
      </span>{" "}
      <Money
        amount={Math.abs(effect)}
        currency={group.currency}
        className="font-bold"
      />
    </span>
  );
}

export function EntryRow({
  group,
  entry,
  href,
  isNew,
  isWaiting,
}: {
  group: Group;
  entry: Entry;
  href: string;
  /** Just saved here, so it lights up once. */
  isNew: boolean;
  isWaiting: boolean;
}) {
  "use memo";
  const c = useT(common);
  const format = useFormat();
  const words = useEntryWords(group);
  const isPayment = entry.kind === "payment";
  const isForeign = entry.currency !== group.currency;
  const pending = words.waiting(entry);

  return (
    <li className={isNew ? "row-new" : undefined}>
      <AppLink
        href={href}
        overlay="push"
        data-entry={entry.id}
        className="flex min-h-15 scroll-mb-22 items-center gap-3 py-2 focus-visible:-outline-offset-3 active:bg-wash"
      >
        <CategoryIcon category={entry.category} kind={entry.kind} />
        <span className="flex min-w-0 flex-[1_1_8rem] flex-wrap items-center justify-between gap-x-3">
          <span className="min-w-0 flex-[1_1_8rem]">
            <span className={`block font-medium wrap-anywhere`}>
              {words.title(entry)}
              {isPayment && (
                <>
                  {" "}
                  <Money amount={entry.baseAmount} currency={group.currency} />
                </>
              )}
            </span>
            <span className="mt-0.5 block text-meta text-muted">
              {format.date(entry.date)}
              {!isPayment && ` · ${words.paid(entry)}`}
              {isForeign && ` (${format.money(entry.amount, entry.currency)})`}
              {pending && ` · ${pending}`}
            </span>
            {isWaiting && (
              <span className="mt-0.5 flex items-center gap-1 text-meta">
                <Icon name="clock" size={16} />
                {c("waiting")}
              </span>
            )}
          </span>
          {!isPayment && <Effect group={group} entry={entry} />}
        </span>
      </AppLink>
    </li>
  );
}
