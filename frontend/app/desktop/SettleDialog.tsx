"use client";

import { useState } from "react";

import { AppLink } from "../components/AppLink";
import { Dialog } from "../components/Dialog";
import { TransferList } from "../components/TransferList";
import { messages as settle } from "../features/settle/messages";
import { SettlePanel, type Step } from "../features/settle/SettlePanel";
import { useT } from "../hooks/i18n";
import { balancesOf } from "../lib/balances";
import type { Group } from "../lib/client";
import { transfers } from "../lib/domain/transfers";
import { type GroupUrl, groupUrl, withoutOverlay } from "../lib/urls";
import { messages } from "./messages";

/** The payments that are open. With exactly one of mine there is nothing to choose. */
export function SettleDialog({
  group,
  url,
  onClose,
}: {
  group: Group;
  url: GroupUrl;
  onClose: () => void;
}) {
  const t = useT(messages);
  const s = useT(settle);
  const base = withoutOverlay(url);
  const open = transfers(balancesOf(group));
  const mine = open.filter(({ from, to }) => [from, to].includes(group.me));
  const only = mine.length === 1 ? mine[0] : undefined;
  const payer = url.payer ?? (url.payee ? null : only?.from) ?? null;
  const payee = url.payee ?? (url.payer ? null : only?.to) ?? null;
  const choosing = !payer && !payee && open.length > 0;
  const [step, setStep] = useState<Step | null>(null);

  return (
    <Dialog
      title={
        step?.title ??
        ((payer && payee) || choosing ? t("settleUp") : s("another"))
      }
      size={choosing ? "sheet" : "wide"}
      onClose={onClose}
      // Not `isStep`, which would start the panel anew: it keeps what was typed.
      onBack={step?.onBack}
    >
      {choosing ? (
        <>
          <TransferList group={group} transfers={open} />
          <AppLink
            href={groupUrl({ ...base, settle: true, payer: group.me })}
            overlay="replace"
            className="word mt-2"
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
          onStep={setStep}
          onClose={onClose}
        />
      )}
    </Dialog>
  );
}
