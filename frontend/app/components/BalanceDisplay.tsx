"use client";

import { useFormat, useT } from "../hooks/i18n";
import { headlines, type Total as Sum } from "../lib/balances";
import { Divide } from "./Divide";
import { messages } from "./messages";
import { Money } from "./Money";
import { Total } from "./Total";

const TONES = { getBack: "text-positive", owe: "text-negative", even: "" };

/** The final total of a screen: word, amount, double rule. One line per currency. */
export function BalanceDisplay({
  totals,
  size = "page",
  settle = false,
  others = 0,
  onOthers,
}: {
  totals: Sum[];
  size?: "page" | "panel";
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
      <div>
        <p
          className={`flex items-center gap-3 ${size === "page" ? "text-title-lg" : "text-title"}`}
        >
          <span className="text-muted-foreground">
            <Divide size="small" settle={settle} />
          </span>
          {t(open ? "youSettled" : "allSettled")}
        </p>
        {open &&
          (onOthers ? (
            <button
              type="button"
              onClick={onOthers}
              className="-mt-1 flex min-h-11 items-center text-left text-small text-muted-foreground underline underline-offset-4"
            >
              {open}
            </button>
          ) : (
            <p className="mt-1 text-small text-muted-foreground">{open}</p>
          ))}
      </div>
    );
  }

  const single = lines.length === 1 && size === "page";
  return (
    <ul className={single ? "" : "space-y-3"}>
      {lines.map(({ currency, word, amount, both }) => (
        <li key={currency}>
          <p
            className={
              single
                ? ""
                : "flex flex-wrap items-baseline justify-between gap-x-4"
            }
          >
            <span className="text-body font-semibold">{t(word)}</span>{" "}
            <span
              className={`${TONES[word]} ${single ? "block w-fit max-w-full" : ""}`}
            >
              {single ? (
                <Total amount={amount} currency={currency} size="xl" />
              ) : (
                <Money
                  amount={amount}
                  currency={currency}
                  className="inline-block border-b-4 border-double border-current text-title-lg"
                />
              )}
            </span>
          </p>
          {both && (
            <p className="mt-2 text-small text-muted-foreground">
              {t("both", {
                back: format.money(both.back, currency),
                owe: format.money(both.owe, currency),
              })}
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}
