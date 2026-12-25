"use client";

import { useT } from "../hooks/i18n";
import type { CurrencyCode, Minor } from "../lib/client";
import { common } from "../lib/i18n/messages";
import { Money } from "./Money";

/** "you owe €4" or, with a name, "Mia owes €4". The amount moves below when space is short. */
export function BalanceText({
  amount,
  currency,
  name,
}: {
  amount: Minor;
  currency: CurrencyCode;
  name?: string;
}) {
  const t = useT(common);
  if (amount === 0) {
    return (
      <span className="text-small text-muted-foreground">{t("settled")}</span>
    );
  }
  const back = amount > 0;
  // In both languages the amount ends the phrase, so the words can be set smaller.
  const none = { amount: "" };
  const words = name
    ? t(back ? "getsBack" : "owes", { name, ...none })
    : t(back ? "youGetBack" : "youOwe", none);

  return (
    <span className={back ? "text-positive" : "text-negative"}>
      <span className="text-small">{words.trim()}</span>{" "}
      <Money
        amount={Math.abs(amount)}
        currency={currency}
        className="text-row"
      />
    </span>
  );
}
