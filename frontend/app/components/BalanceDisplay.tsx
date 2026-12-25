"use client";

import type { ReactNode } from "react";

import { useFormat, useT } from "../hooks/i18n";
import { headlines, type Total } from "../lib/balances";
import { AppLink } from "./AppLink";
import { BigNumber } from "./BigNumber";
import { Button } from "./Button";
import { Divide } from "./Divide";
import { messages } from "./messages";
import { Money } from "./Money";
import { SumSlab } from "./SumSlab";

interface Step {
  /** "Settle up with Mia" */
  text: string;
  note?: ReactNode;
  href?: string;
  overlay?: "push" | "replace";
  onClick?: () => void;
}

/**
 * Where I stand: what I owe is a slab with the `step` that ends it, what I get back a number in ink below green
 * words. Several currencies are never added up.
 */
export function BalanceDisplay({
  totals,
  step,
  quiet = false,
  max,
  settle = false,
  others = 0,
  onOthers,
}: {
  totals: Total[];
  /** Left out: there is nothing to do here, so nothing looks like it. */
  step?: Step;
  /** What I owe is no slab either, because something else on the screen has one. */
  quiet?: boolean;
  /** Of the number, in rem. */
  max?: number;
  /** The last balance has just become 0 on this device. */
  settle?: boolean;
  /** For one group: so many payments between the others are open, though I am even. */
  others?: number;
  /** Shows those payments. */
  onOthers?: () => void;
}) {
  const t = useT(messages);
  const format = useFormat();
  const lines = headlines(totals);

  if (lines.length === 0) {
    const open = others > 0 && t("othersOpen", { count: others });
    return (
      <div className="py-4">
        <p className="flex items-center gap-3 text-head">
          <Divide settle={settle} />
          {t(open ? "youSettled" : "allSettled")}
        </p>
        {open &&
          (onOthers ? (
            <Button onClick={onOthers}>{open}</Button>
          ) : (
            <p className="mt-1 text-meta text-muted">{open}</p>
          ))}
      </div>
    );
  }

  const due = step && !quiet ? lines.filter(({ word }) => word === "owe") : [];
  const rest = lines.filter((line) => !due.includes(line));
  const isAlone = rest.length === 1 && due.length === 0;
  const bothOf = ({ both, currency }: (typeof lines)[number]) =>
    both && (
      <p key={currency} className="mt-2 text-meta text-muted">
        {t("both", {
          back: format.money(both.back, currency),
          owe: format.money(both.owe, currency),
        })}
      </p>
    );

  return (
    <>
      {step && due.length > 0 && (
        <div className="bleed">
          <SumSlab
            {...step}
            label={t("owe")}
            sums={due}
            action={step.text}
            max={max}
          />
        </div>
      )}
      {due.map(bothOf)}
      {isAlone
        ? rest.map((line) => (
            <div key={line.currency} className="py-4">
              <p
                className={`mb-2 font-medium ${line.word === "getBack" ? "text-plus" : ""}`}
              >
                {t(line.word)}
              </p>
              <BigNumber
                amount={line.amount}
                currency={line.currency}
                max={max}
              />
              {bothOf(line)}
              {step &&
                (step.href ? (
                  <AppLink
                    href={step.href}
                    overlay={step.overlay}
                    className="word word-main mt-2"
                  >
                    {step.text}
                  </AppLink>
                ) : (
                  <Button
                    variant="main"
                    onClick={step.onClick}
                    className="mt-2"
                  >
                    {step.text}
                  </Button>
                ))}
            </div>
          ))
        : rest.length > 0 && (
            <ul className="divide-y border-b">
              {rest.map((line) => (
                <li key={line.currency} className="py-3">
                  <p
                    className={`flex flex-wrap items-baseline justify-between gap-x-4 ${line.word === "getBack" ? "text-plus" : ""}`}
                  >
                    {t(line.word)}{" "}
                    <Money
                      amount={line.amount}
                      currency={line.currency}
                      className="text-head"
                    />
                  </p>
                  {bothOf(line)}
                </li>
              ))}
            </ul>
          )}
    </>
  );
}
