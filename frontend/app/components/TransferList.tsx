"use client";

import { useState } from "react";

import { useFormat, useT } from "../hooks/i18n";
import { balanceOf } from "../lib/balances";
import type { Group, Transfer } from "../lib/client";
import { groupUrl } from "../lib/urls";
import { AppLink } from "./AppLink";
import { Avatar } from "./Avatar";
import { Icon } from "./Icon";
import { messages } from "./messages";
import { Money } from "./Money";

function TransferRow({ group, from, to, amount }: { group: Group } & Transfer) {
  const t = useT(messages);
  const format = useFormat();
  const payer = group.members.find(({ id }) => id === from);
  const payee = group.members.find(({ id }) => id === to);
  if (!payer || !payee) return null;

  const names = { a: payer.name, b: payee.name };
  const sums = {
    x: format.money(Math.abs(balanceOf(group, from)), group.currency),
    y: format.money(balanceOf(group, to), group.currency),
  };
  const text =
    from === group.me
      ? t("youPay", { name: payee.name })
      : to === group.me
        ? t("paysYou", { name: payer.name })
        : t("pays", names);
  const why =
    from === group.me
      ? t("whyFromYou", { ...sums, b: payee.name })
      : to === group.me
        ? t("whyToYou", { ...sums, a: payer.name })
        : t("whyText", { ...names, ...sums });

  return (
    <li className="py-1">
      <AppLink
        href={groupUrl({ g: group.id, settle: true, payer: from, payee: to })}
        overlay="push"
        className="flex min-h-14 items-center gap-3 focus-visible:-outline-offset-2"
      >
        <span aria-hidden="true" className="flex items-center gap-1">
          <Avatar {...payer} size={28} />
          <Icon name="arrow" size={16} />
          <Avatar {...payee} size={28} />
        </span>
        <span className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-3">
          <span className="font-semibold">{text}</span>
          <Money
            amount={amount}
            currency={group.currency}
            className="text-row"
          />
        </span>
        <span className="text-muted-foreground">
          <Icon name="forward" size={16} />
        </span>
      </AppLink>
      <details className="group/why text-small text-muted-foreground">
        <summary className="flex min-h-11 w-fit list-none items-center gap-1 underline decoration-1 underline-offset-4 pointer-fine:min-h-8">
          {t("why")}
          <span className="group-open/why:rotate-180">
            <Icon name="down" size={16} />
          </span>
        </summary>
        <p className="pb-3">{why}</p>
      </details>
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
  return (
    <>
      <ul className="divide-y">
        {transfers.slice(0, cut ? limit : undefined).map((transfer) => (
          <TransferRow
            key={`${transfer.from}${transfer.to}`}
            group={group}
            {...transfer}
          />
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
    </>
  );
}
