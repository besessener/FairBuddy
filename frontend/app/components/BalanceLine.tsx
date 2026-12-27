"use client";

import { useT } from "../hooks/i18n";
import { type BalanceRow, balanceRows } from "../lib/balances";
import type { CurrencyCode, Group, Member, MemberId } from "../lib/client";
import { common } from "../lib/i18n/messages";
import { Avatar } from "./Avatar";
import { Icon } from "./Icon";
import { messages } from "./balances/messages";
import { Money } from "./Money";

/** "Gets back" grows right from the centre line, "owes" grows left. */
function Bar({ side, percent }: Pick<BalanceRow, "side" | "percent">) {
  return (
    <span aria-hidden="true" className="relative grid h-5 grid-cols-2">
      <span className="absolute inset-y-0 left-1/2 w-px bg-ink" />
      <span
        style={{ width: `${percent}%` }}
        className={`bar my-auto h-3 ${
          side === "back" ? "col-start-2 bg-plus" : "justify-self-end bg-ink"
        }`}
      />
    </span>
  );
}

/** Reads on from the name in the same row: "Mia" "gets back €4". */
function Balance({
  member: { balance },
  mine,
  currency,
}: {
  member: Member;
  mine: boolean;
  currency: CurrencyCode;
}) {
  const t = useT(messages);
  const c = useT(common);
  if (balance === 0) {
    return <span className="text-meta text-muted">{c("settled")}</span>;
  }
  const words =
    balance > 0
      ? t(mine ? "meBack" : "otherBack")
      : t(mine ? "meOwe" : "otherOwes");
  return (
    <span className={balance > 0 ? "text-plus" : ""}>
      <span className={`text-meta ${balance > 0 ? "" : "text-muted"}`}>
        {words}
      </span>{" "}
      <Money
        amount={Math.abs(balance)}
        currency={currency}
        className="font-medium"
      />
    </span>
  );
}

export function BalanceLine({
  group,
  onSelect,
}: {
  group: Group;
  onSelect?: (member: MemberId) => void;
}) {
  const t = useT(common);
  const rows = balanceRows(group);
  // Without any bar the zero line would be a stray tick below every name.
  const bars = rows.some(({ side }) => side !== "none");
  return (
    <ul className="@container divide-y">
      {rows.map(({ member, side, percent }) => {
        const mine = member.id === group.me;
        const balance = (
          <Balance member={member} mine={mine} currency={group.currency} />
        );
        const chevron = onSelect && (
          <span className="flex-none @max-xs:hidden">
            <Icon name="forward" />
          </span>
        );
        const row = (
          <span
            className={`grid min-w-0 flex-1 gap-x-4 gap-y-1 text-left ${bars ? "py-2.5 @lg:grid-cols-[10rem_1fr_11rem] @lg:items-center" : "py-2"}`}
          >
            <span className="flex flex-wrap items-center gap-x-3">
              <span className="flex min-w-0 items-center gap-3">
                <Avatar {...member} size={28} />
                <span className="min-w-0 font-medium wrap-anywhere">
                  {mine ? t("you") : member.name}
                </span>
              </span>
              <span
                className={`ml-auto flex items-center gap-2 text-right ${bars ? "@lg:hidden" : ""}`}
              >
                <span>{balance}</span>
                {chevron}
              </span>
            </span>
            {bars && (
              <>
                <Bar side={side} percent={percent} />
                <span className="hidden items-center justify-end gap-2 text-right @lg:flex">
                  <span>{balance}</span>
                  {chevron}
                </span>
              </>
            )}
          </span>
        );
        return (
          <li key={member.id}>
            {onSelect ? (
              <div className="bleed flex hover:bg-wash">
                <button
                  type="button"
                  onClick={() => onSelect(member.id)}
                  className="flex min-w-0 flex-1 px-(--m) focus-visible:-outline-offset-3"
                >
                  {row}
                </button>
              </div>
            ) : (
              <span className="flex">{row}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
