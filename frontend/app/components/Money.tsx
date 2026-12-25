"use client";

import { useFormat } from "../hooks/i18n";
import type { CurrencyCode, Minor } from "../lib/client";

export function Money({
  amount,
  currency,
  signed,
  className = "",
}: {
  amount: Minor;
  currency: CurrencyCode;
  signed?: boolean;
  className?: string;
}) {
  const format = useFormat();
  return (
    <span className={`whitespace-nowrap tabular-nums ${className}`}>
      {format.money(amount, currency, signed)}
    </span>
  );
}
