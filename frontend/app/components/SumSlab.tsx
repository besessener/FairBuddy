"use client";

import type { ReactNode } from "react";

import type { CurrencyCode, Minor } from "../lib/client";
import { AppLink } from "./AppLink";
import { BigNumber } from "./BigNumber";
import { Icon } from "./Icon";

/** The slab with an amount: what I owe, and the step that ends it. A link with `href`, else a button. */
export function SumSlab({
  label,
  sums,
  action,
  note,
  max = 6.25,
  href,
  overlay,
  onClick,
}: {
  label: string;
  /** One line for each currency, never added up. */
  sums: { amount: Minor; currency: CurrencyCode }[];
  action: string;
  /** Small below the action, such as the group. */
  note?: ReactNode;
  /** Of the number, in rem. */
  max?: number;
  href?: string;
  overlay?: "push" | "replace";
  onClick?: () => void;
}) {
  const content = (
    <>
      <span className="block text-body font-medium tracking-normal">
        {label}{" "}
      </span>
      {sums.map(({ amount, currency }) => (
        <span key={currency} className="mt-0.5 block">
          <BigNumber
            amount={amount}
            currency={currency}
            max={sums.length > 1 ? Math.min(max, 3) : max}
          />{" "}
        </span>
      ))}
      <span
        className={`flex min-h-11 items-center justify-between gap-3 ${note ? "py-3" : "pt-1.5 pb-2"}`}
      >
        <span className="min-w-0">
          {action}
          {note && (
            <span className="block text-meta font-normal tracking-normal">
              {" "}
              {note}
            </span>
          )}
        </span>
        <Icon name="arrow" size={24} />
      </span>
    </>
  );
  return href ? (
    <AppLink href={href} overlay={overlay} className="slab slab-sum">
      {content}
    </AppLink>
  ) : (
    <button type="button" onClick={onClick} className="slab slab-sum">
      {content}
    </button>
  );
}
