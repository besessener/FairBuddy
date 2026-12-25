"use client";

import { useFormat } from "../hooks/i18n";
import type { CurrencyCode, Minor } from "../lib/client";
import { Money } from "./Money";

/** A final amount over the double rule. Long ones and large text get smaller type, never a cut. */
export function Total({
  amount,
  currency,
  size,
}: {
  amount: Minor;
  currency: CurrencyCode;
  size: "xl" | "lg";
}) {
  const { length } = useFormat().money(amount, currency);
  const look =
    size === "xl"
      ? { className: "text-amount-xl", max: "3.5rem" }
      : { className: "text-amount-lg", max: "2.75rem" };
  return (
    <span
      className={`inline-block border-b-4 border-double border-current pb-1 ${look.className}`}
      style={{
        fontSize: `min(${look.max}, (100vw - 4rem) / ${length} / 0.55)`,
        lineHeight: 1.05,
      }}
    >
      <Money amount={amount} currency={currency} />
    </span>
  );
}
