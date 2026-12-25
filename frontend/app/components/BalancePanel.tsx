"use client";

import { useT } from "../hooks/i18n";
import type { Group } from "../lib/client";
import { transfers } from "../lib/domain/transfers";
import { balancesOf } from "../lib/balances";
import { BalanceLine } from "./BalanceLine";
import { messages } from "./balances/messages";
import { TransferList } from "./TransferList";

/** Balances beside the expenses of a group: on tablets, and in the inspector while it is idle. */
export function BalancePanel({ group }: { group: Group }) {
  const t = useT(messages);
  const payments = transfers(balancesOf(group));
  return (
    <div className="space-y-6">
      <section>
        <h2 className="text-title">{t("balances")}</h2>
        <BalanceLine group={group} />
      </section>
      {payments.length > 0 && (
        <section>
          <h2 className="text-title">{t("whoPays")}</h2>
          <TransferList group={group} transfers={payments} limit={5} />
        </section>
      )}
    </div>
  );
}
