"use client";

import dynamic from "next/dynamic";
import { useState } from "react";

import { BalanceDisplay } from "../../components/BalanceDisplay";
import { messages as shared } from "../../components/messages";
import { useT } from "../../hooks/i18n";
import { sumTotals } from "../../lib/balances";
import type { Group } from "../../lib/client";
import { groupUrl } from "../../lib/urls";
import { nextPayments } from "./payments";

const SettleNextDialog = dynamic(
  () => import("./SettleNext").then((module) => module.SettleNextDialog),
  { ssr: false },
);

/** Where I stand in all groups. The step settles my only payment, or asks which one. */
export function HomeBalance({ groups }: { groups: Group[] }) {
  const t = useT(shared);
  const [isChoosing, setIsChoosing] = useState(false);
  const next = nextPayments(groups);
  const mine = next.filter(({ iPay }) => iPay);
  const [only, another] = mine.length > 0 ? mine : next;
  const step =
    only && !another
      ? {
          text: t("settleWith", { name: only.person.name }),
          note: `${only.group.emoji} ${only.group.name}`,
          href: groupUrl({
            g: only.group.id,
            settle: true,
            payer: only.iPay ? only.group.me : only.person.id,
            payee: only.iPay ? only.person.id : only.group.me,
          }),
        }
      : {
          text: t("settleUp"),
          note: t("payments", { count: next.length }),
          onClick: () => setIsChoosing(true),
        };
  return (
    <>
      <BalanceDisplay totals={sumTotals(groups)} step={step} />
      {isChoosing && (
        <SettleNextDialog
          groups={groups}
          onClose={() => setIsChoosing(false)}
        />
      )}
    </>
  );
}
