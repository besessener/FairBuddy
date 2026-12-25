"use client";

import { useState } from "react";

import { AppLink } from "../../components/AppLink";
import { Button } from "../../components/Button";
import { CategoryIcon } from "../../components/CategoryIcon";
import { Icon } from "../../components/Icon";
import { Money } from "../../components/Money";
import { useFormat, useT } from "../../hooks/i18n";
import type { Entry, Group, MemberId } from "../../lib/client";
import { categories, common, kinds } from "../../lib/i18n/messages";
import { groupUrl } from "../../lib/urls";
import { audit } from "./audit/audit";
import { messages } from "./audit/messages";

const STEP = 20;

/** Why somebody owes or gets back what they do: the sum, and every entry behind it. */
export function MemberAudit({
  group,
  member,
  entries,
}: {
  group: Group;
  member: MemberId;
  entries: Entry[];
}) {
  const t = useT(messages);
  const c = useT(common);
  const k = useT(kinds);
  const cat = useT(categories);
  const format = useFormat();
  const [shown, setShown] = useState(STEP);

  const person = group.members.find(({ id }) => id === member);
  if (!person) return null;
  const mine = member === group.me;
  const { currency } = group;
  const money = (amount: number) => format.money(amount, currency);
  const { lines, ...sums } = audit(entries, member);
  const nameOf = (id: MemberId) =>
    id === group.me
      ? t("you")
      : (group.members.find((other) => other.id === id)?.name ?? c("someone"));

  const rows = [
    { label: t("paid"), amount: sums.paid, always: true },
    { label: t("share"), amount: -sums.share, always: true },
    { label: t("sent"), amount: sums.sent, always: false },
    { label: t("received"), amount: -sums.received, always: false },
  ].filter(({ amount, always }) => always || amount !== 0);
  const { balance } = person;
  const verdict =
    balance === 0
      ? t("even")
      : balance > 0
        ? t(mine ? "meBack" : "back")
        : t(mine ? "meOwe" : "owes");
  const tone =
    balance === 0 ? "" : balance > 0 ? "text-positive" : "text-negative";

  const describe = ({ entry, paid, share }: (typeof lines)[number]) =>
    entry.kind === "payment"
      ? format.date(entry.date)
      : `${format.date(entry.date)} · ${
          paid > 0
            ? t("paidEntry", { paid: money(paid), share: money(share) })
            : t("shareEntry", { share: money(share) })
        }`;
  const titleOf = (entry: Entry) =>
    entry.kind === "payment"
      ? t(group.me in entry.payers ? "paymentByMe" : "payment", {
          a: nameOf(Object.keys(entry.payers)[0]!),
          b: nameOf(Object.keys(entry.shares)[0]!),
        })
      : entry.title || (entry.category ? cat(entry.category) : k(entry.kind));

  return (
    <div className="space-y-6">
      <dl className="text-body">
        {rows.map(({ label, amount }) => (
          <div
            key={label}
            className="flex items-baseline justify-between gap-4 py-1"
          >
            <dt>{label}</dt>
            <dd>
              <Money amount={amount} currency={currency} signed />
            </dd>
          </div>
        ))}
        <div
          className={`mt-2 flex flex-wrap items-baseline justify-between gap-x-4 border-t pt-2 ${tone}`}
        >
          <dt className="text-row">{verdict}</dt>
          <dd>
            <Money
              amount={Math.abs(balance)}
              currency={currency}
              className="double-rule inline-block text-title-lg"
            />
          </dd>
        </div>
      </dl>

      {sums.balance !== balance && (
        <p
          role="status"
          className="flex gap-2 text-small text-muted-foreground"
        >
          <Icon name="clock" />
          {t("loading")}
        </p>
      )}

      <section>
        <h3 className="text-row">{t("entries")}</h3>
        {lines.length === 0 ? (
          <p className="py-3 text-body text-muted-foreground">{t("none")}</p>
        ) : (
          <ul className="divide-y">
            {lines.slice(0, shown).map((line) => (
              <li key={line.entry.id}>
                <AppLink
                  href={groupUrl({ g: group.id, e: line.entry.id })}
                  overlay="push"
                  className="-mx-2 flex min-h-16 items-center gap-3 rounded-control px-2 py-2 focus-visible:-outline-offset-2"
                >
                  <CategoryIcon
                    category={line.entry.category}
                    kind={line.entry.kind}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold wrap-anywhere">
                      {titleOf(line.entry)}
                    </span>
                    <span className="block text-small text-muted-foreground">
                      {describe(line)}
                    </span>
                  </span>
                  <Money
                    amount={line.effect}
                    currency={currency}
                    signed
                    className={`text-row ${line.effect > 0 ? "text-positive" : line.effect < 0 ? "text-negative" : ""}`}
                  />
                </AppLink>
              </li>
            ))}
          </ul>
        )}
        {lines.length > shown && (
          <Button full onClick={() => setShown(shown + STEP)}>
            {t("more", { count: Math.min(STEP, lines.length - shown) })}
          </Button>
        )}
        {sums.paid !== 0 && (
          <AppLink
            href={groupUrl({ g: group.id, by: member })}
            overlay="push"
            className="button button-quiet mt-2 -ml-3"
          >
            <Icon name="filter" />
            {mine ? t("showMine") : t("showAll", { name: person.name })}
          </AppLink>
        )}
      </section>
    </div>
  );
}
