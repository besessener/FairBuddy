"use client";

import { useState } from "react";

import { useFormat, useT } from "../hooks/i18n";
import { balanceOf } from "../lib/balances";
import type { Group, Transfer } from "../lib/client";
import { groupUrl } from "../lib/urls";
import { AppLink } from "./AppLink";
import { FaceRow } from "./Avatar";
import { Button } from "./Button";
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
        className="-mx-2 flex min-h-15 items-center gap-3 px-2 py-1 hover:bg-wash focus-visible:-outline-offset-3 lg:min-h-12"
      >
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3">
          <FaceRow members={[payer, payee]} />
          <span className="flex min-w-0 flex-[1_1_7rem] flex-wrap items-baseline justify-between gap-x-3">
            <span className="wrap-anywhere">{text}</span>
            <Money
              amount={amount}
              currency={group.currency}
              className="ml-auto text-right font-medium"
            />
          </span>
        </span>
        <span className="text-muted @max-xs:hidden">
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

/** Each row leads to settling that payment. Mine come first and are never cut off. */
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
  const isMine = ({ from, to }: Transfer) => [from, to].includes(group.me);
  const mine = transfers.filter(isMine);
  const sorted = [...mine, ...transfers.filter((each) => !isMine(each))];
  const most = all ? Infinity : Math.max(limit, mine.length);
  const cut = transfers.length > most;
  const rows = sorted.slice(0, most).map((transfer) => ({
    ...{ group, ...transfer },
    key: `${transfer.from}${transfer.to}`,
  }));
  return (
    <>
      <ul className="@container divide-y">
        {rows.map(({ key, ...row }) => (
          <TransferRow key={key} {...row} />
        ))}
      </ul>
      {cut && (
        <Button onClick={() => setAll(true)}>
          {t("allPayments", { count: transfers.length })}
        </Button>
      )}
      {rows.length > 0 && (
        <details className="group/why border-t text-meta text-muted">
          <summary className="word list-none text-ink">{t("why")}</summary>
          <ul className="stack-2 pb-3">
            {rows.map(({ key, ...row }) => (
              <Why key={key} {...row} />
            ))}
          </ul>
        </details>
      )}
    </>
  );
}
