"use client";

import { AppLink } from "../../components/AppLink";
import { Avatar } from "../../components/Avatar";
import { Dialog } from "../../components/Dialog";
import { Icon } from "../../components/Icon";
import { Money } from "../../components/Money";
import { useT } from "../../hooks/i18n";
import type { Group } from "../../lib/client";
import { groupUrl } from "../../lib/urls";
import { messages } from "./messages";
import { type NextPayment, nextPayments } from "./payments";

/** My payments of all groups, one tap away from settling. */
function List({ next }: { next: NextPayment[] }) {
  const t = useT(messages);
  return (
    <ul className="divide-y">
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
              className="flex min-h-15 items-center gap-3 py-2 focus-visible:-outline-offset-3"
            >
              <Avatar {...person} />
              <span className="min-w-0 flex-1">
                <span className="block font-medium wrap-anywhere">
                  {t(iPay ? "youPay" : "paysYou", { name })}
                </span>
                <span className="block truncate text-meta text-muted">
                  {group.emoji} {group.name}
                </span>
              </span>
              <Money
                amount={amount}
                currency={group.currency}
                className={`font-medium ${iPay ? "" : "text-plus"}`}
              />
              <span className="text-muted">
                <Icon name="forward" size={16} />
              </span>
            </AppLink>
          </li>
        );
      })}
    </ul>
  );
}

/** Renders nothing when nothing is open. */
export function SettleNext({ groups }: { groups: Group[] }) {
  const t = useT(messages);
  const next = nextPayments(groups);
  if (next.length === 0) return null;
  return (
    <section aria-labelledby="settle-next">
      <h2 id="settle-next" className="mb-2 text-head">
        {t("settleNext")}
      </h2>
      <List next={next} />
    </section>
  );
}

export function SettleNextDialog({
  groups,
  onClose,
}: {
  groups: Group[];
  onClose: () => void;
}) {
  const t = useT(messages);
  return (
    <Dialog title={t("settleNext")} onClose={onClose}>
      <List next={nextPayments(groups)} />
    </Dialog>
  );
}
