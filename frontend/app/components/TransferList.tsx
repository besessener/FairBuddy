"use client";

import { useState } from "react";

import { useFormat, useT } from "../hooks/i18n";
import { balanceOf } from "../lib/balances";
import type { Group, Transfer } from "../lib/client";
import { groupUrl } from "../lib/urls";
import { AppLink } from "./AppLink";
import { Avatar } from "./Avatar";
import { Icon } from "./Icon";
import { messages } from "./balances/messages";
import { Money } from "./Money";

type Row = { group: Group } & Transfer;

const peopleOf = ({ group, from, to }: Row) => ({
  payer: group.members.find(({ id }) => id === from),
  payee: group.members.find(({ id }) => id === to),
});

function TransferRow(props: Row) {
  const { group, from, to, amount } = props;
  const t = useT(messages);
  const { payer, payee } = peopleOf(props);
  if (!payer || !payee) return null;
  const text =
    from === group.me
      ? t("youPay", { name: payee.name })
      : to === group.me
        ? t("paysYou", { name: payer.name })
        : t("pays", { a: payer.name, b: payee.name });

  return (
    <li>
      <AppLink
        href={groupUrl({ g: group.id, settle: true, payer: from, payee: to })}
        overlay="push"
        className="-mx-2 flex min-h-16 items-center gap-3 rounded-control px-2 py-1 focus-visible:-outline-offset-2"
      >
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3">
          <span aria-hidden="true" className="flex items-center gap-1">
            <Avatar {...payer} size={28} />
            <Icon name="arrow" size={16} />
            <Avatar {...payee} size={28} />
          </span>
          <span className="flex min-w-0 flex-[1_1_7rem] flex-wrap items-baseline justify-between gap-x-3">
            <span className="font-semibold wrap-anywhere">{text}</span>
            <Money
              amount={amount}
              currency={group.currency}
              className="text-row"
            />
          </span>
        </span>
        <span className="text-muted-foreground">
          <Icon name="forward" size={16} />
        </span>
      </AppLink>
    </li>
  );
}

/** The sums of the two people, which are the reason for the payment. */
function Why(props: Row) {
  const { group, from, to } = props;
  const t = useT(messages);
  const format = useFormat();
  const { payer, payee } = peopleOf(props);
  if (!payer || !payee) return null;
  const a = payer.name;
  const b = payee.name;
  const x = format.money(Math.abs(balanceOf(group, from)), group.currency);
  const y = format.money(balanceOf(group, to), group.currency);
  return (
    <li>
      {from === group.me
        ? t("whyFromYou", { x, y, b })
        : to === group.me
          ? t("whyToYou", { x, y, a })
          : t("whyText", { a, b, x, y })}
    </li>
  );
}

/** Each row leads to settling that payment. */
export function TransferList({
  group,
  transfers,
  limit = Infinity,
}: {
  group: Group;
  transfers: Transfer[];
  limit?: number;
}) {
  const t = useT(messages);
  const [all, setAll] = useState(false);
  const cut = !all && transfers.length > limit;
  const rows = transfers.slice(0, cut ? limit : undefined).map((transfer) => ({
    ...{ group, ...transfer },
    key: `${transfer.from}${transfer.to}`,
  }));
  return (
    <>
      <ul className="divide-y">
        {rows.map(({ key, ...row }) => (
          <TransferRow key={key} {...row} />
        ))}
      </ul>
      {cut && (
        <button
          type="button"
          onClick={() => setAll(true)}
          className="button button-quiet w-full border-t"
        >
          {t("allPayments", { count: transfers.length })}
        </button>
      )}
      {rows.length > 0 && (
        <details className="group/why border-t text-small text-muted-foreground">
          <summary className="flex min-h-11 w-fit list-none items-center gap-1 underline decoration-1 underline-offset-4">
            {t("why")}
            <span className="group-open/why:rotate-180">
              <Icon name="down" size={16} />
            </span>
          </summary>
          <ul className="space-y-2 pb-3">
            {rows.map(({ key, ...row }) => (
              <Why key={key} {...row} />
            ))}
          </ul>
        </details>
      )}
    </>
  );
}
