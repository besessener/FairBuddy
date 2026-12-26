"use client";

import { useT } from "../hooks/i18n";
import type { Group } from "../lib/client";
import { transfers } from "../lib/domain/transfers";
import { balancesOf } from "../lib/balances";
import { views } from "../lib/i18n/messages";
import { BalanceLine } from "./BalanceLine";
import { messages } from "./balances/messages";
import { TransferList } from "./TransferList";

const MANY = 8;

/** Balances beside the expenses of a group: on tablets, and in the inspector while it is idle. */
export function BalancePanel({ group }: { group: Group }) {
  const t = useT(messages);
  const v = useT(views);
  const payments = transfers(balancesOf(group));
  const balances = (
    <section>
      <h2 className="text-head">{v("balances")}</h2>
      <BalanceLine group={group} />
    </section>
  );
  // With many people, who pays whom would stand far below.
  const isLong = group.members.length > MANY;
  return (
    <div className="stack-6">
      {!isLong && balances}
      {payments.length > 0 && (
        <section>
          <h2 className="text-head">{t("whoPays")}</h2>
          <TransferList group={group} transfers={payments} limit={5} />
        </section>
      )}
      {isLong && balances}
    </div>
  );
}
