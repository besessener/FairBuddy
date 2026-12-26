"use client";

import type { ReactNode } from "react";

import { Money } from "../components/Money";
import { useFormat, useT } from "../hooks/i18n";
import { balanceRows, balancesOf } from "../lib/balances";
import type { Entry, Group } from "../lib/client";
import { todayLocal } from "../lib/clock";
import { transfers } from "../lib/domain/transfers";
import { totals } from "../lib/find";
import { views } from "../lib/i18n/messages";
import { myEffect } from "../lib/ledger";
import type { GroupUrl } from "../lib/urls";
import { useFilterParts } from "./filterParts";
import { useRows } from "./LedgerView";
import { messages } from "./messages";
import { useEntryWords } from "../features/entry/words/useEntryWords";
import { sectionsOf } from "../lib/ledger";

const HEAD =
  "border-b-2 border-black pt-3 pb-1 pr-3 text-left text-[9pt] font-normal";
const CELL = "border-b border-[#ccc] py-1.5 pr-3 align-baseline";
const AMOUNT = "pr-0! text-right whitespace-nowrap figures";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="break-inside-avoid">
      <h2 className="mb-1 text-go">{title}</h2>
      {children}
    </section>
  );
}

/** A statement for A4: who stands where, how to settle, and every entry. */
export function PrintSheet({
  group,
  entries,
  complete,
  url,
}: {
  group: Group;
  entries: Entry[];
  complete: boolean;
  url: GroupUrl;
}) {
  const t = useT(messages);
  const v = useT(views);
  const format = useFormat();
  const words = useEntryWords(group);
  const { rows, filters, sort } = useRows(group, entries, url);
  const parts = useFilterParts(group, filters);
  const { me, currency } = group;
  const { nameOf } = words;
  const payments = transfers(balancesOf(group));
  const sum = totals(rows, me);
  const transfer = ({ from, to }: { from: string; to: string }) => {
    const [a, b] = [nameOf(from), nameOf(to)];
    if (from === me) return t("youPay", { b });
    return to === me ? t("paysYou", { a }) : t("paysTo", { a, b });
  };

  return (
    <article
      data-theme="light"
      data-printing
      className="hidden bg-white text-[10.5pt] text-black print:block"
    >
      <header className="mb-6 flex items-baseline justify-between gap-6">
        <h1 className="text-title">{group.name}</h1>
        <p className="whitespace-nowrap">
          {t("printed", { date: format.date(todayLocal(), "long") })}
        </p>
      </header>
      <div className="mb-8 grid grid-cols-2 gap-10">
        <Section title={v("balances")}>
          <table className="w-full">
            <tbody>
              {balanceRows(group).map(({ member }) => (
                <tr key={member.id}>
                  <th scope="row" className={`${CELL} text-left font-normal`}>
                    {nameOf(member.id)}
                  </th>
                  <td className={`${CELL} ${AMOUNT}`}>
                    <Money
                      amount={member.balance}
                      currency={currency}
                      signed
                      className="font-medium"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
        {payments.length > 0 && (
          <Section title={t("payments")}>
            <table className="w-full">
              <tbody>
                {payments.map((payment) => (
                  <tr key={`${payment.from}${payment.to}`}>
                    <th scope="row" className={`${CELL} text-left font-normal`}>
                      {transfer(payment)}
                    </th>
                    <td className={`${CELL} ${AMOUNT}`}>
                      <Money
                        amount={payment.amount}
                        currency={currency}
                        className="font-medium"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Section>
        )}
      </div>
      <h2 className="text-go">
        {parts.length > 0
          ? parts.map(({ name }) => name).join(", ")
          : t("printedAll")}
      </h2>
      <p className="mb-2">
        {t("result", {
          count: rows.length,
          total: format.money(sum.spent, currency),
          share: format.money(sum.share, currency),
        })}
        {!complete && <> {t("printedFewer")}</>}
      </p>
      <table className="w-full">
        <thead>
          <tr>
            <th className={HEAD}>{t("date")}</th>
            <th className={HEAD}>{t("colTitle")}</th>
            <th className={HEAD}>{t("payer")}</th>
            <th className={`${HEAD} ${AMOUNT}`}>{t("colAmount")}</th>
            <th className={`${HEAD} ${AMOUNT}`}>{t("colEffect")}</th>
          </tr>
        </thead>
        {sectionsOf(rows, sort, rows.length).map((block) => (
          <tbody key={block.month ?? "all"}>
            {block.month && (
              <tr className="break-after-avoid">
                <th
                  colSpan={3}
                  scope="rowgroup"
                  className="border-b border-[#ccc] pt-4 pb-1.5 text-left font-bold"
                >
                  {format.date(`${block.month}-01`, "month")}
                </th>
                <td
                  className={`border-b border-[#ccc] pt-4 pb-1.5 font-bold ${AMOUNT}`}
                >
                  <Money amount={block.total} currency={currency} />
                </td>
                <td className="border-b border-[#ccc]" />
              </tr>
            )}
            {block.entries.map((entry) => {
              const effect = myEffect(entry, me);
              const sign = entry.kind === "refund" ? -1 : 1;
              return (
                <tr key={entry.id} className="break-inside-avoid">
                  <td className={`${CELL} whitespace-nowrap`}>
                    {format.date(entry.date, "long")}
                  </td>
                  <td className={CELL}>
                    <span className="font-medium">{words.title(entry)}</span>
                    {entry.note && (
                      <span className="block text-[9pt]">{entry.note}</span>
                    )}
                  </td>
                  <td className={CELL}>
                    {entry.kind === "payment" ? "" : words.payer(entry).name}
                  </td>
                  <td className={`${CELL} ${AMOUNT}`}>
                    <Money
                      amount={sign * entry.baseAmount}
                      currency={currency}
                    />
                    {entry.currency !== currency && (
                      <span className="block text-[9pt]">
                        <Money
                          amount={entry.amount}
                          currency={entry.currency}
                        />
                      </span>
                    )}
                  </td>
                  <td className={`${CELL} ${AMOUNT} pl-4`}>
                    {effect !== null && entry.kind !== "payment" && (
                      <Money
                        amount={effect}
                        currency={currency}
                        signed
                        className="font-bold"
                      />
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        ))}
      </table>
    </article>
  );
}
