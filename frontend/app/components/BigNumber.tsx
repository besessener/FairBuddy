"use client";

import { useFormat } from "../hooks/i18n";
import type { CurrencyCode, Minor } from "../lib/client";
import { fitNumber } from "./fit";

/** The amount that a screen is about, as wide as its place allows. Long ones get smaller, never cut. */
export function BigNumber({
  amount,
  currency,
  max,
}: {
  amount: Minor;
  currency: CurrencyCode;
  /** In rem. */
  max?: number;
}) {
  const text = useFormat().money(amount, currency);
  return (
    <span className="@container block">
      {/* It breaks only when somebody spaces the letters out. */}
      <span
        className="block text-number wrap-anywhere whitespace-normal"
        style={fitNumber(text, max)}
      >
        {text}
      </span>
    </span>
  );
}
