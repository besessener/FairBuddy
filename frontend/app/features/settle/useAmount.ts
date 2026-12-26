"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";

import { useFormat, useT } from "../../hooks/i18n";
import { announce } from "../../lib/announce";
import type { CurrencyCode, Minor } from "../../lib/client";
import { parseAmount } from "../../lib/forms/amount";
import { haptic } from "../../lib/haptics";
import { messages } from "./messages";

/** The field for the amount. It follows what is open until somebody types. */
export function useAmount(open: Minor, currency: CurrencyCode) {
  const t = useT(messages);
  const format = useFormat();
  const input = useRef<HTMLInputElement>(null);
  const [first] = useState(open);
  // Null: all that is open, also when the balance changes. What somebody has entered stays.
  const [typed, setTyped] = useState<string | null>(null);
  const [isChecked, setIsChecked] = useState(false);

  const text = typed ?? (open > 0 ? format.plain(open, currency) : "");
  const parsed = parseAmount(text, currency);
  const amount = "minor" in parsed ? parsed.minor : null;

  const hasChanged = typed === null && open !== first && open > 0;
  const tellChange = useEffectEvent(() => {
    if (hasChanged)
      announce(t("changedOpen", { amount: format.money(open, currency) }));
  });
  useEffect(() => tellChange(), [open]);

  const problem = () =>
    text.trim() === ""
      ? t("noAmount")
      : t("wrongAmount", { example: format.plain(1250, currency) });
  return {
    input,
    text,
    /** Null: nothing usable is typed yet. */
    amount,
    /** Something else is open than when the page was opened. */
    hasChanged,
    error: isChecked && amount === null ? problem() : null,
    setTyped: (next: string | null) => {
      setTyped(next);
      setIsChecked(false);
    },
    /** Says what is wrong when it is false. */
    check: () => {
      setIsChecked(true);
      if (amount !== null) return true;
      haptic("rejected");
      input.current?.focus();
      return false;
    },
  };
}
