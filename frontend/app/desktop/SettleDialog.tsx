"use client";

import dynamic from "next/dynamic";

import { AppLink } from "../components/AppLink";
import { Dialog } from "../components/Dialog";
import { SkeletonRows } from "../components/SkeletonRows";
import { TransferList } from "../components/TransferList";
import { useT } from "../hooks/i18n";
import { balancesOf } from "../lib/balances";
import type { Group } from "../lib/client";
import { transfers } from "../lib/domain/transfers";
import { closeOverlay } from "../lib/navigate";
import { type GroupUrl, groupUrl, withoutOverlay } from "../lib/urls";
import { messages } from "./messages";

const SettlePanel = dynamic(
  () =>
    import("../features/settle/SettlePanel").then(
      (module) => module.SettlePanel,
    ),
  { ssr: false, loading: () => <SkeletonRows rows={5} /> },
);

/** The payments that are open. With exactly one of mine there is nothing to choose. */
export function SettleDialog({ group, url }: { group: Group; url: GroupUrl }) {
  const t = useT(messages);
  const base = withoutOverlay(url);
  const close = () => void closeOverlay(groupUrl(base));
  const open = transfers(balancesOf(group));
  const mine = open.filter(({ from, to }) => [from, to].includes(group.me));
  const only = mine.length === 1 ? mine[0] : undefined;
  const payer = url.payer ?? (url.payee ? null : only?.from) ?? null;
  const payee = url.payee ?? (url.payer ? null : only?.to) ?? null;
  const choosing = !payer && !payee && open.length > 0;
  const others = open.filter((transfer) => !mine.includes(transfer));

  return (
    <Dialog
      title={t("settleUp")}
      size={choosing ? "sheet" : "wide"}
      onClose={close}
    >
      {choosing ? (
        <>
          <TransferList group={group} transfers={[...mine, ...others]} />
          <AppLink
            href={groupUrl({ ...base, settle: true, payer: group.me })}
            overlay="replace"
            className="button mt-4 w-full"
          >
            {t("otherPayment")}
          </AppLink>
        </>
      ) : (
        <SettlePanel
          key={`${payer}${payee}`}
          group={group}
          payer={payer}
          payee={payee}
          wide
          onClose={close}
        />
      )}
    </Dialog>
  );
}
