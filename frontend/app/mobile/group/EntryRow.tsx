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

/** What the entry does to my balance: the amount over its words, which are read first. */
function Effect({ group, entry }: { group: Group; entry: Entry }) {
  "use memo";
  const t = useT(messages);
  const c = useT(common);
  const effect = myEffect(entry, group.me);
  if (!effect)
    return (
      <span className="ml-auto text-small text-muted-foreground">
        {effect === null ? c("notInvolved") : t("even")}
      </span>
    );
  return (
    <span
      className={`ml-auto flex flex-col-reverse items-end ${effect > 0 ? "text-positive" : "text-negative"}`}
    >
      <span className="text-[0.75rem] leading-4">
        {c(effect > 0 ? "youGetBack" : "youOwe", { amount: "" }).trim()}
      </span>{" "}
      <Money
        amount={Math.abs(effect)}
        currency={group.currency}
        className="text-row"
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
        className="flex min-h-16 scroll-mt-20 scroll-mb-44 items-center gap-3 px-4 py-2.5 focus-visible:-outline-offset-2 active:bg-muted"
      >
        <CategoryIcon category={entry.category} kind={entry.kind} />
        <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3">
          <span className="min-w-0 flex-[1_1_8.5rem]">
            <span
              className={`block text-body leading-5.5 wrap-anywhere ${isPayment ? "" : "font-semibold"}`}
            >
              {words.title(entry)}
              {isPayment && (
                <>
                  {" "}
                  <Money
                    amount={entry.baseAmount}
                    currency={group.currency}
                    className="font-semibold"
                  />
                </>
              )}
            </span>
            <span className="mt-0.5 block text-small text-muted-foreground">
              {format.date(entry.date)}
              {!isPayment && ` · ${words.paid(entry)}`}
              {isForeign && ` (${format.money(entry.amount, entry.currency)})`}
              {pending && ` · ${pending}`}
            </span>
            {isWaiting && (
              <span className="mt-0.5 flex items-center gap-1 text-small font-medium">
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
