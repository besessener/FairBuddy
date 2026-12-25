"use client";

import { AppLink } from "../../components/AppLink";
import { Avatar } from "../../components/Avatar";
import { Icon } from "../../components/Icon";
import { Money } from "../../components/Money";
import { useT } from "../../hooks/i18n";
import type { Group } from "../../lib/client";
import { groupUrl } from "../../lib/urls";
import { messages } from "./messages";
import { nextPayments } from "./payments";

/** My payments of all groups, one tap away from settling. Renders nothing when nothing is open. */
export function SettleNext({ groups }: { groups: Group[] }) {
  const t = useT(messages);
  const next = nextPayments(groups);
  if (next.length === 0) return null;
  return (
    <section aria-labelledby="settle-next">
      <h2 id="settle-next" className="mb-2 text-title">
        {t("settleNext")}
      </h2>
      <ul className="divide-y rounded-card bg-card px-4 card-lift">
        {next.map(({ group, person, iPay, amount }) => {
          const { name } = person;
          return (
            <li key={`${group.id}${person.id}`}>
              <AppLink
                href={groupUrl({
                  g: group.id,
                  settle: true,
                  payer: iPay ? group.me : person.id,
                  payee: iPay ? person.id : group.me,
                })}
                className="flex min-h-16 items-center gap-3 py-2 focus-visible:-outline-offset-2"
              >
                <Avatar {...person} />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold wrap-anywhere">
                    {t(iPay ? "youPay" : "paysYou", { name })}
                  </span>
                  <span className="block truncate text-small text-muted-foreground">
                    {group.emoji} {group.name}
                  </span>
                </span>
                <Money
                  amount={amount}
                  currency={group.currency}
                  className={`text-row ${iPay ? "text-negative" : "text-positive"}`}
                />
                <span className="text-muted-foreground">
                  <Icon name="forward" size={16} />
                </span>
              </AppLink>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
