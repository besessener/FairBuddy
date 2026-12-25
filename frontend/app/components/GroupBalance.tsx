"use client";

import { useState } from "react";

import { useT } from "../hooks/i18n";
import { balancesOf, totalsOf } from "../lib/balances";
import type { Group } from "../lib/client";
import { transfers } from "../lib/domain/transfers";
import { type GroupUrl, groupUrl } from "../lib/urls";
import { BalanceDisplay } from "./BalanceDisplay";
import { messages } from "./messages";

/** The next payment of mine in words, and where it leads. */
export function useStep(
  group: Group,
  url: GroupUrl = { g: group.id },
  onSeveral?: () => void,
) {
  const t = useT(messages);
  const payments = transfers(balancesOf(group));
  const mine = payments.filter(({ from, to }) => [from, to].includes(group.me));
  const [only, another] = mine;
  const other = group.members.find(
    ({ id }) => id === (only?.from === group.me ? only.to : only?.from),
  );
  const step =
    only && other && !another
      ? {
          text: t("settleWith", { name: other.name }),
          href: groupUrl({
            ...url,
            settle: true,
            payer: only.from,
            payee: only.to,
          }),
        }
      : {
          text: t("settleUp"),
          note: t("payments", { count: mine.length }),
          href: onSeveral ? undefined : groupUrl({ ...url, settle: true }),
          onClick: onSeveral,
        };
  return { step: { ...step, overlay: "push" as const }, open: payments.length };
}

/** Where I stand in one group, with the way to settle it. */
export function GroupBalance({
  group,
  url,
  quiet,
  max,
  onSeveral,
  onOthers,
}: {
  group: Group;
  /** The page below the dialog that opens. */
  url?: GroupUrl;
  /** The slab of this screen is somewhere else. */
  quiet?: boolean;
  /** Of the number, in rem. */
  max?: number;
  /** When there are several payments, one has to be picked first. Left out: the dialog asks. */
  onSeveral?: () => void;
  /** Shows what is open between the others. */
  onOthers?: () => void;
}) {
  const { step, open } = useStep(group, url, onSeveral);
  const isEven = open === 0;
  // Only when the last debt goes away while somebody looks, the ÷ comes to rest.
  const [wasOpen, setWasOpen] = useState(!isEven);
  if (!isEven && !wasOpen) setWasOpen(true);
  return (
    <BalanceDisplay
      totals={totalsOf(group)}
      step={step}
      quiet={quiet}
      max={max}
      settle={isEven && wasOpen}
      others={open}
      onOthers={onOthers}
    />
  );
}
