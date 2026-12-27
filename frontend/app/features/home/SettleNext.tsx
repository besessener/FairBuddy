"use client";

import { AppLink } from "../../components/AppLink";
import { Avatar } from "../../components/Avatar";
import { Dialog } from "../../components/Dialog";
import { Money } from "../../components/Money";
import { useT } from "../../hooks/i18n";
import { groupUrl } from "../../lib/urls";
import { messages } from "./messages";
import type { NextPayment } from "./payments";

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
              className="bleed flex min-h-15 items-center gap-3 px-(--m) py-2 focus-visible:-outline-offset-3 hover:bg-wash active:bg-wash"
            >
              <Avatar {...person} />
              <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3 wrap-anywhere">
                <span className="min-w-0 flex-[1_1_7rem]">
                  <span className="block font-medium">
                    {t(iPay ? "youPay" : "paysYou", { name })}
                  </span>
                  <span className="block text-meta text-muted">
                    {group.emoji} {group.name}
                  </span>
                </span>
                <Money
                  amount={amount}
                  currency={group.currency}
                  className={`ml-auto font-medium ${iPay ? "" : "text-plus"}`}
                />
              </span>
            </AppLink>
          </li>
        );
      })}
    </ul>
  );
}

export function SettleNext({ next }: { next: NextPayment[] }) {
  const t = useT(messages);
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
  next,
  onClose,
}: {
  next: NextPayment[];
  onClose: () => void;
}) {
  const t = useT(messages);
  return (
    <Dialog title={t("settleNext")} onClose={onClose}>
      <List next={next} />
    </Dialog>
  );
}
